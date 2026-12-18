/**
 * Adapted from preact-scroll-viewport
 * Renders only the rows near the viewport.
 */

import { state, effect, ref } from '../../packages/kyvo/core';
import { listen } from '../../packages/kyvo/helpers';

const EVENT_OPTS = {
	passive: true,
	capture: true
};

// Buffer of extra rows rendered beyond the visible window in each direction.
// Also the alignment chunk for the start index so we don't shift on every
// scroll tick. Tuned for the entries list; not configurable.
const OVERSCAN = 20;

export default ({ items, renderer, rowHeight }) => {
	const s = state({ offset: 0, height: 0 }), me = ref(() => /** @type {{ el?: HTMLElement | null }} */ ({}));

	const resized = () => {
		if (innerHeight !== s.height) s.height = innerHeight;
	};

	const scrolled = () => {
		s.offset = Math.max(0, me.el && -me.el.getBoundingClientRect().top || 0);
	};

	listen(window, 'resize', resized, EVENT_OPTS);
	listen(window, 'scroll', scrolled, EVENT_OPTS);
	// Refs run before effects, so me.el is set by the time this measures.
	effect(() => { resized(); scrolled(); });

	let start = (s.offset / rowHeight)|0;
	let visibleRowCount = (s.height / rowHeight)|0;

	start = Math.max(0, start - (start % OVERSCAN));
	visibleRowCount += OVERSCAN;

	const visible = items.slice(start, start + 1 + visibleRowCount);

	return (
		<div style={{ height: rowHeight * items.length + 'px' }} ref={el => { me.el = el; }}>
			<div class="fade-down" style={{ position: 'relative', top: start*rowHeight + 'px' }}>
				{renderer(visible)}
			</div>
		</div>
	);
}
