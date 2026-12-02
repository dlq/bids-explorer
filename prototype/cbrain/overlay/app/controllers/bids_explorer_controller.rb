class BidsExplorerController < ApplicationController
  before_action :login_required
  before_action :load_dataset

  rescue_from ActiveRecord::RecordNotFound, BidsExplorerCache::Missing, Errno::ENOENT,
    Errno::ENOTDIR, Errno::ELOOP, Errno::EACCES, with: :not_found
  rescue_from BidsExplorerCache::Changed, with: :changed
  rescue_from BidsExplorerCache::TooLarge, with: :too_large

  def show
    render layout: false
  end

  def branch
    cache = staged_cache
    return unless cache
    render json: cache.branch(params.fetch(:path, ''))
  end

  def member
    cache = staged_cache
    return unless cache
    limit = params[:limit]
    unless limit.is_a?(String) && limit.match?(/\A[1-9][0-9]{0,7}\z/) && limit.to_i <= BidsExplorerCache::MAX_BYTES
      return render json: { error: 'Invalid preview byte limit.' }, status: 400
    end
    bytes = cache.member(params[:member_id], params[:revision], limit.to_i)
    send_data bytes, type: 'application/octet-stream', disposition: 'attachment', filename: 'bids-member'
    response.headers['Cache-Control'] = 'private, no-store'
  end

  private

  def load_dataset
    response.headers['Cache-Control'] = 'private, no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    @dataset = Userfile.find_accessible_by_user(params[:id], current_user, access_requested: :read)
    raise ActiveRecord::RecordNotFound unless @dataset.is_a?(BidsDataset)
    provider = @dataset.data_provider
    raise ActiveRecord::RecordNotFound if @dataset.archived? || provider.meta[:no_viewers] ||
      provider.not_syncable? || !provider.rr_allowed_syncing?
  end

  def staged_cache
    staged = %w[InSync CacheNewer].include?(@dataset.local_sync_status(:refresh)&.status)
    # LocalDataProvider's cache path is the provider path itself. CBRAIN can
    # confirm its fast-sync state without copying collection data.
    provider = @dataset.data_provider
    if staged || (provider.is_a?(LocalDataProvider) && provider.online? && @dataset.is_locally_cached?)
      return BidsExplorerCache.new(@dataset.cache_full_path)
    end
    render json: { error: 'This dataset is not staged. Sync it to the BrainPortal cache and refresh Explore.' }, status: 409
    nil
  end

  def not_found
    head :not_found
  end

  def changed
    render json: { error: 'The collection changed. Refresh Explore and select the file again.' }, status: 409
  end

  def too_large
    render json: { error: 'File exceeds the browser preview limit.' }, status: 413
  end
end
