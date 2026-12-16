import { describe, expect, it } from 'vitest';
import { todosReducer, type Todo } from '../src/todos';

const milk: Todo = { id: '1', title: 'Buy milk', done: false };

describe('todosReducer', () => {
  it('adds a todo with a trimmed title and ignores blank titles', () => {
    const afterAdd = todosReducer([], { type: 'add', id: '1', title: '  Buy milk  ' });
    expect(afterAdd).toEqual([milk]);
    expect(todosReducer(afterAdd, { type: 'add', id: '2', title: '   ' })).toBe(afterAdd);
  });

  it('toggles a todo between open and done', () => {
    const done = todosReducer([milk], { type: 'toggle', id: '1' });
    expect(done[0]?.done).toBe(true);
    expect(todosReducer(done, { type: 'toggle', id: '1' })[0]?.done).toBe(false);
  });

  it('deletes a todo by id', () => {
    expect(todosReducer([milk], { type: 'delete', id: '1' })).toEqual([]);
  });
});
