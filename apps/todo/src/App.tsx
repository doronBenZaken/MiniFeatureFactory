import { useReducer, useState, type FormEvent } from 'react';
import { todosReducer } from './todos';

export function App() {
  const [todos, dispatch] = useReducer(todosReducer, []);
  const [title, setTitle] = useState('');

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    dispatch({ type: 'add', id: crypto.randomUUID(), title });
    setTitle('');
  }

  return (
    <main>
      <h1>Todos</h1>
      <form onSubmit={handleSubmit}>
        <label htmlFor="new-todo">New todo</label>
        <input id="new-todo" value={title} onChange={(event) => setTitle(event.target.value)} />
        <button type="submit">Add</button>
      </form>
      {todos.length === 0 ? (
        <p>Nothing to do yet.</p>
      ) : (
        <ul>
          {todos.map((todo) => (
            <li key={todo.id}>
              <label>
                <input
                  type="checkbox"
                  checked={todo.done}
                  onChange={() => dispatch({ type: 'toggle', id: todo.id })}
                />
                {todo.title}
              </label>
              <button type="button" onClick={() => dispatch({ type: 'delete', id: todo.id })}>
                Delete {todo.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
