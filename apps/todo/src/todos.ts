export interface Todo {
  id: string;
  title: string;
  done: boolean;
}

export type TodoAction =
  | { type: 'add'; id: string; title: string }
  | { type: 'toggle'; id: string }
  | { type: 'delete'; id: string };

/** Pure state changes for the todo list, kept apart from the UI so they are easy to test. */
export function todosReducer(todos: Todo[], action: TodoAction): Todo[] {
  switch (action.type) {
    case 'add': {
      const title = action.title.trim();
      if (!title) return todos;
      return [...todos, { id: action.id, title, done: false }];
    }
    case 'toggle':
      return todos.map((todo) => (todo.id === action.id ? { ...todo, done: !todo.done } : todo));
    case 'delete':
      return todos.filter((todo) => todo.id !== action.id);
  }
}
