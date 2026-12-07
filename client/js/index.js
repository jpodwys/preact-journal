import { h, render } from '../packages/kyvo/core';
import App from '../components/app';
import { loadEntries } from './load';

// The app is drawn once the cached entries are in, so nothing on screen can add to a list that is not yet the user's whole list.
loadEntries().then(() => render(<App />, document.body));

if('serviceWorker' in navigator){
  navigator.serviceWorker.register('/sw.js');
}

