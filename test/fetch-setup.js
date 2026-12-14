// Replaces window.fetch for the whole run, so no test can reach a real server: a request no route matches is rejected.
// Between tests, fetchMock.removeRoutes().clearHistory() starts afresh.
import fetchMock from 'fetch-mock';

fetchMock.mockGlobal();
