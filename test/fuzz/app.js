// What the fuzzer runs: the app's real entry point, plus a handle on its state for the seeds that set it directly.
import '../../client/js/index.js';
import { app, set } from '../../client/js/app-state';
import { route } from '../../client/js/navigation';
import { getEntries } from '../../client/js/actions/entry-actions';

window.fuzzApp = { app, set, route, getEntries };
