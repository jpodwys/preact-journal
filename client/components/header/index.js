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


export default () => {
	// Only on /search: leaving it clears the text, and a write still pending must not bring it back.
	const search = debounced(e => { if(app.view === '/search') app.filterText = e.target.value; }, 100);
	const { view, userId, filter, filterText } = app;
	if(!userId || view === '/switch') return;
	const entryCount = viewEntries().length;
	const filterIcon = filter === '' ? 'star-empty' : 'star-filled';
	const filterTo = filter === '' ? 'favorites' : '';
	const isEntry = view === '/entry' || view === '/new';
	// selected() scans every entry, so only look when an entry is on screen.
	const [entry] = isEntry ? selected() : [];
	const favoriteIcon = entry && entry.favorited ? 'star-filled' : 'star-empty';

	return (
		<header class="nav-set dark-fill">
			{view === '/entries' &&
				<span class="h3 fade-down">{`${entryCount} Entries`}</span>
			}

			{(view === '/search' || view === '/months' || isEntry) &&
				<a href={view !== '/search' && (filter || filterText) ? '/search' : '/entries'} onclick={onBack} aria-label="Back">
					<Icon icon="back" key="header-back" class="fade-up"/>
				</a>
			}

			{view === '/months' &&
				<span class="h3 fade-up">By month</span>
			}

			{view === '/search' &&
				<form class="search-form fade-up" onsubmit={cancelAndBlur} aria-label="Search">
					<Icon icon={filterIcon} onclick={() => { app.filter = filterTo; }} role="button" aria-label="Toggle favorites filter"/>
					<input
						id="fi"
						autocomplete="off"
						value={filterText}
						placeholder="Search"
						oninput={search}/>
					<span class="search-entry-count">{entryCount}</span>
					<Icon icon="clear" key="header-clear" onclick={clearFilters} role="button" aria-label="Clear filters"/>
				</form>
			}

			{view === '/entries' &&
				<a href="/search" aria-label="Search">
					<Icon icon="search" onclick={() => setTimeout(() => document.getElementById('fi').focus(), 200)} key="header-search" class="fade-down"/>
				</a>
			}
			{entry && !entry.newEntry &&
				<Icon icon="delete" key="header-delete" onclick={() => showConfirmDeleteEntryModal(entry)} class="fade-up" role="button" aria-label="Delete entry"/>
			}
			{entry && navigator.share &&
				<Icon icon="share" key="header-share" onclick={() => shareEntry(entry)} class="fade-up" role="button" aria-label="Share entry"/>
			}
			{entry && !entry.newEntry &&
				<Icon icon={favoriteIcon} onclick={() => toggleFavorite(entry)} class="fade-up" role="button" aria-label="Toggle favorite"/>
			}
			<Icon icon="menu" key="header-menu" onclick={() => { app.dialogMode = 'menu'; }} class="fade-down" role="button" aria-label="Menu"/>

			{view === '/entries' &&
				<a href="/entry/new" class="add-entry elevated grow" aria-label="New entry">
					<Icon icon="clear" key="header-add" class="rotate45"/>
				</a>
			}
		</header>
	);
}
