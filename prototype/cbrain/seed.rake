namespace :bids_explore do
  task seed: :environment do
    # Run only in a disposable local BrainPortal. Password comes from its private environment.
    require 'json'

    owner = User.admin
    password = ENV.fetch('CBRAIN_ADMIN_PASSWORD')
    [
      [AdminUser, 'bidsexploretester'],
      [NormalUser, 'bidsexploredenied'],
    ].each do |model, login|
      user = model.find_or_initialize_by(login: login)
      if user.new_record?
        user.assign_attributes(full_name: login, email: "#{login}@example.invalid",
          site_id: owner.site_id, password: password, password_confirmation: password,
          password_reset: false)
        user.save!
      end
      user.all_licenses_signed = 'yes'
    end

    require 'fileutils'
    storage = '/data/bids-explore-fixture'
    FileUtils.mkdir_p(storage)
    provider = EnCbrainLocalDataProvider.find_or_initialize_by(name: 'BidsExploreFixtureStorage')
    provider.update!(user_id: owner.id, group_id: owner.own_group.id, remote_dir: storage,
      online: true, read_only: false, not_syncable: false)
    dataset = BidsDataset.find_or_initialize_by(name: 'synthetic-explore.bids',
      user_id: owner.id, group_id: owner.own_group.id, data_provider_id: provider.id)
    dataset.cache_copy_from_local_file(ENV.fetch('BIDS_EXPLORER_FIXTURE'))
    abort 'Fixture is not staged' unless %w[InSync CacheNewer].include?(dataset.local_sync_status(:refresh)&.status)
    puts JSON.generate(dataset_id: dataset.id)
  end
end
