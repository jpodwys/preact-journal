import { h } from '../../packages/kyvo/core';
import { debounced } from '../../packages/kyvo/helpers';
import Icon from '../icon';
import { plainClick } from '../../js/navigation';
import { app, viewEntries, selected } from '../../js/app-state';
import { clearFilters, showConfirmDeleteEntryModal, toggleFavorite, shareEntry } from '../../js/actions/entry-actions';

const cancelAndBlur = e => {
	e.preventDefault();
	e.currentTarget.elements.fi.blur();
}

const onBack = e => {
	if(!plainClick(e)) return;
	e.preventDefault();
	e.stopPropagation();
	history.back();
};


export default (props, ctx) => {
	// Only on /search: leaving it clears the text, and a write still pending must not bring it back.
	const search = debounced(ctx, e => { if(app.view === '/search') app.filterText = e.target.value; }, 100);
	const { view, userId, filter, filterText } = app, [entry] = selected();
	if(!userId || view === '/switch') return;
	const entryCount = viewEntries().length;
	const filterIcon = filter === '' ? 'star-empty' : 'star-filled';
	const filterTo = filter === '' ? 'favorites' : '';
	const favoriteIcon = entry && entry.favorited ? 'star-filled' : 'star-empty';
	const isEntry = view === '/entry' || view === '/new';

	return (
		<header class="dark-fill">
			<div class="inner-header">
				<div class="nav-set">
					{view === '/entries' &&
						<span class="h3 fade-down">{`${entryCount} Entries`}</span>
					}

					{(view === '/search' || isEntry) &&
						<a href={view !== '/search' && (filter || filterText) ? '/search' : '/entries'} onclick={onBack} aria-label="Back">
							<Icon icon="back" key="header-back" class="fade-up"/>
						</a>
					}
				</div>

				<div class="nav-set flex-grow nav-search">
					{view === '/search' &&
						<form class="search-form fade-up" onsubmit={cancelAndBlur} aria-label="Search">
							<span class="nav-set">
								<Icon icon={filterIcon} onclick={() => { app.filter = filterTo; }} role="button" aria-label="Toggle favorites filter"/>
							</span>
							<input
								id="fi"
								autocomplete="off"
								value={filterText}
								placeholder="Search"
								oninput={search}/>
							<span class="nav-set">
								<span class="search-entry-count">{entryCount}</span>
							</span>
							<span class="nav-set">
								<Icon icon="clear" key="header-clear" onclick={clearFilters} role="button" aria-label="Clear filters"/>
							</span>
						</form>
					}
				</div>

				<div class="nav-set">
					{view === '/entries' &&
						<a href="/search" aria-label="Search">
							<Icon icon="search" onclick={() => setTimeout(() => document.getElementById('fi').focus(), 200)} key="header-search" class="fade-down"/>
						</a>
					}
					{entry && !entry.newEntry && isEntry &&
						<Icon icon="delete" key="header-delete" onclick={() => showConfirmDeleteEntryModal(entry)} class="fade-up" role="button" aria-label="Delete entry"/>
					}
					{entry && isEntry && navigator.share &&
						<Icon icon="share" key="header-share" onclick={() => shareEntry(entry)} class="fade-up" role="button" aria-label="Share entry"/>
					}
					{entry && !entry.newEntry && isEntry &&
						<Icon icon={favoriteIcon} onclick={() => toggleFavorite(entry)} class="fade-up" role="button" aria-label="Toggle favorite"/>
					}
				</div>

				<div class="nav-set">
					<Icon icon="menu" key="header-menu" onclick={() => { app.dialogMode = 'menu'; }} class="fade-down" role="button" aria-label="Menu"/>
				</div>

				{view === '/entries' &&
					<div class="button--fab add-entry elevated grow">
						<a href="/entry/new" aria-label="New entry">
							<Icon icon="clear" key="header-add" class="rotate45"/>
						</a>
					</div>
				}
			</div>
		</header>
	);
}
