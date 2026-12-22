# parcel-inbox agent instructions

Read README.md before changing behavior. Preserve documented security boundaries and
keep deployment state separate from development. Never commit credentials or private runtime data.

## Cross-workstation continuity

Read `docs/workstation.md` for canonical repository, setup and current-state pointers.
Meaningful work must remain recoverable from another workstation. Before ending a
meaningful unit of work, run relevant checks, update durable project context when
project state has changed, create a descriptive Git commit, and push it to the
canonical remote. Do not leave the only copy of meaningful work on the local workstation.
Use logical verified checkpoints, not every tiny edit or broken intermediate work.
Fetch before starting; inspect branch/upstream, dirty files and ahead/behind state.
Never reset local work, force-push, automatically resolve divergence, or copy secrets.
If a check or push fails, preserve the work and report what remains local.
