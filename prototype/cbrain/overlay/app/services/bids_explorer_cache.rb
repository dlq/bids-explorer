require 'digest'

# Browser previews use an already-staged collection. All names below are relative
# to that collection, and a file is read through the descriptor whose revision was checked.
class BidsExplorerCache
  class Missing < StandardError; end
  class Changed < StandardError; end
  class TooLarge < StandardError; end

  MAX_BYTES = 64 * 1024 * 1024
  MAX_CHILDREN = 10_000

  def initialize(root)
    @root = File.realpath(root)
    raise Missing unless File.lstat(root).directory?
  end

  def branch(path)
    directory, stat = resolve(path)
    raise Missing unless stat.directory?

    members = []
    complete = true
    Dir.each_child(directory).with_index do |name, index|
      if index == MAX_CHILDREN
        complete = false
        break
      end
      next unless valid_piece?(name)
      child = File.lstat(File.join(directory, name))
      next unless child.file? || child.directory?
      relative = path.empty? ? name : "#{path}/#{name}"
      members << {
        id: relative, path: relative, kind: child.directory? ? 'directory' : 'file',
        revision: revision(child),
      }
    rescue Errno::ENOENT
      complete = false
    end
    raise Changed unless revision(stat) == revision(File.lstat(directory))
    { members: members, coverage: complete ? 'complete' : 'incomplete' }
  end

  def member(id, expected, limit)
    path, stat = resolve(id)
    raise Missing unless stat.file?
    raise Changed unless expected == revision(stat)
    raise TooLarge if stat.size > limit || limit > MAX_BYTES

    File.open(path, File::RDONLY | File::NOFOLLOW | File::NONBLOCK) do |file|
      file.binmode
      current = file.stat
      raise Changed unless current.file? && revision(current) == expected
      # Recheck the path after open, before delivering any bytes.
      _, current_path = resolve(id)
      raise Changed unless revision(current_path) == expected

      bytes = file.read(limit + 1) || ''.b
      raise TooLarge if bytes.bytesize > limit
      raise Changed unless bytes.bytesize == current.size && revision(file.stat) == expected
      bytes
    end
  end

  private

  def valid_piece?(piece)
    piece.valid_encoding? && !piece.empty? && piece.bytesize <= 255 &&
      !piece.start_with?('.') && !piece.match?(/[\\\x00-\x1f\x7f]/)
  end

  def resolve(path)
    raise Missing unless path.is_a?(String) && path.bytesize <= 4096
    parts = path.empty? ? [] : path.split('/', -1)
    raise Missing if parts.length > 128 || parts.any? { |part| !valid_piece?(part) }

    candidate = @root
    stat = File.lstat(candidate)
    parts.each do |part|
      raise Missing unless stat.directory?
      candidate = File.join(candidate, part)
      stat = File.lstat(candidate)
      raise Missing if stat.symlink?
    end
    real = File.realpath(candidate)
    raise Missing unless real == candidate
    [candidate, stat]
  end

  def revision(stat)
    Digest::SHA256.hexdigest([stat.dev, stat.ino, stat.size, stat.mtime.to_r, stat.ctime.to_r].join(':'))
  end
end
