# Register when CBRAIN loads the model. Bootstrap and migrations may run before
# the userfiles table exists.
Rails.autoloaders.main.on_load('BidsDataset') do |model, _path|
  model.has_viewer :name => 'Explore', :partial => :bids_explore
end

Rails.application.routes.append do
  get 'userfiles/:id/bids-explore', to: 'bids_explorer#show', as: :bids_explore_portal
  get 'userfiles/:id/bids-explore/branch', to: 'bids_explorer#branch', as: :bids_explore_branch
  get 'userfiles/:id/bids-explore/member', to: 'bids_explorer#member', as: :bids_explore_member
end
