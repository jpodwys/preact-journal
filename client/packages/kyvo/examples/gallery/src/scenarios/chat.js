import { effect, ref, store } from 'kyvo/core';

// A fake socket. It greets you shortly after connecting and echoes what you send.
function connect(room, receive) {
  const timers = [];
  const later = text => timers.push(setTimeout(() => receive(text), 150));
  later('Welcome to #' + room);
  return {
    send: text => later('echo: ' + text),
    close: () => timers.forEach(clearTimeout)
  };
}

const ROOMS = ['general', 'random'];
const chat = store({ room: 'general', messages: { general: [], random: [] }, drafts: { general: '', random: '' } });
const add = (room, text) => { chat.messages = { ...chat.messages, [room]: [...chat.messages[room], text] }; };

function Room(props) {
  const me = ref(() => ({}));
  const messages = chat.messages[props.room];
  // One connection per room. Changing room closes the old one first.
  effect(() => {
    const room = props.room;
    me.socket = connect(room, text => add(room, text));
    return () => me.socket.close();
  }, [props.room]);

  // A second effect needs nothing extra: effects are told apart by their order. It runs after the new messages are on the page.
  effect(() => { me.element.scrollTop = me.element.scrollHeight; }, [messages]);

  const send = e => {
    e.preventDefault();
    const text = chat.drafts[props.room].trim();
    if (!text) return;
    add(props.room, text);
    me.socket.send(text);
    e.currentTarget.reset();
    chat.drafts = { ...chat.drafts, [props.room]: '' };
  };

  return (
    <div>
      <ul class="messages" ref={el => { me.element = el; }}>
        {messages.map(text => <li>{text}</li>)}
      </ul>
      <form onsubmit={send}>
        <input aria-label="Message" value={chat.drafts[props.room]}
          oninput={e => { chat.drafts = { ...chat.drafts, [props.room]: e.target.value }; }} />
        <button>Send</button>
      </form>
    </div>
  );
}

export default () => (
  <div>
    {ROOMS.map(room => (
      <button aria-pressed={String(chat.room === room)} onclick={() => { chat.room = room; }}>#{room}</button>
    ))}
    <Room room={chat.room} />
  </div>
);
