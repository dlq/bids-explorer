require 'fileutils'
require 'minitest/autorun'
require 'tmpdir'
require_relative 'overlay/app/services/bids_explorer_cache'

class BidsExplorerCacheTest < Minitest::Test
  def setup
    @fixture = Dir.mktmpdir
    @root = File.join(@fixture, 'synthetic.bids')
    FileUtils.mkdir_p(File.join(@root, 'sub-01'))
    File.write(File.join(@root, 'sub-01', 'scan.nii'), 'image')
    File.write(File.join(@root, 'dataset_description.json'), '{}')
    @cache = BidsExplorerCache.new(@root)
  end

  def teardown
    FileUtils.remove_entry(@fixture)
  end

  def test_lists_immediate_members_and_reads_the_exact_revision
    assert_equal %w[dataset_description.json sub-01], @cache.branch('')[:members].map { |row| row[:path] }.sort
    member = @cache.branch('sub-01')[:members].fetch(0)
    assert_equal 'sub-01/scan.nii', member[:id]
    assert_equal 'image', @cache.member(member[:id], member[:revision], 5)
    assert_raises(BidsExplorerCache::TooLarge) { @cache.member(member[:id], member[:revision], 4) }
    File.write(File.join(@root, member[:id]), 'new contents')
    assert_raises(BidsExplorerCache::Changed) { @cache.member(member[:id], member[:revision], 20) }
  end

  def test_symlinks_are_excluded_and_missing_or_invalid_paths_fail_closed
    File.symlink(File.join(@root, 'dataset_description.json'), File.join(@root, 'linked.json'))
    File.symlink(File.join(@root, 'sub-01'), File.join(@root, 'linked-folder'))
    refute @cache.branch('')[:members].any? { |row| row[:path].start_with?('linked') }
    %w[linked.json linked-folder/scan.nii /sub-01/scan.nii sub-01//scan.nii sub-01/../dataset_description.json].each do |path|
      assert_raises(BidsExplorerCache::Missing) { @cache.member(path, 'unused', 20) }
    end
  end
end
