import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App';

describe('App', () => {
  it('adds a todo from the form and marks it done', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText('Nothing to do yet.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('New todo'), 'Write tests');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    const checkbox = screen.getByRole('checkbox', { name: 'Write tests' });
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  it('deletes a todo', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText('New todo'), 'Walk the dog');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: 'Delete Walk the dog' }));

    expect(screen.queryByText('Walk the dog')).not.toBeInTheDocument();
  });
});
