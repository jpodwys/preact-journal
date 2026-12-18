import { state } from 'kyvo/core';

export default function Counter() {
  // State that belongs to this component. Assigning to it re-renders the app.
  const s = state({ count: 0 });

  return (
    <div>
      <button onclick={() => s.count++}>Clicked {s.count} times</button>
      <button onclick={() => { s.count = 0; }}>Reset</button>
    </div>
  );
}
