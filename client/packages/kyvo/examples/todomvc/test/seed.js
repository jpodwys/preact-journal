// Imported before the app, so these are what the store finds when it is first created.
localStorage.setItem('todos-kyvo', JSON.stringify([{ id: 7, title: 'seeded', completed: true }]));
history.replaceState(null, '', '#/completed');
