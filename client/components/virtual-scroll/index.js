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
	const s = state({ start: 0, height: 0 }), me = ref(() => /** @type {{ el?: HTMLElement | null }} */ ({}));

	const resized = () => {
		if (innerHeight !== s.height) s.height = innerHeight;
	};

	const scrolled = () => {
		const row = Math.max(0, me.el && -me.el.getBoundingClientRect().top || 0) / rowHeight | 0;
		// Only the aligned row is state: a scroll within the same chunk writes the same value, so it renders nothing.
		s.start = row - row % OVERSCAN;
	};

	listen(window, 'resize', resized, EVENT_OPTS);
	listen(window, 'scroll', scrolled, EVENT_OPTS);
	// Refs run before effects, so me.el is set by the time this measures.
	effect(() => { resized(); scrolled(); });

	const { start } = s;
	const visibleRowCount = ((s.height / rowHeight)|0) + OVERSCAN;

	const visible = items.slice(start, start + 1 + visibleRowCount);

	return (
		<div style={{ height: rowHeight * items.length + 'px' }} ref={el => { me.el = el; }}>
			<div class="fade-down" style={{ position: 'relative', top: start*rowHeight + 'px' }}>
				{renderer(visible)}
			</div>
		</div>
	);
}
