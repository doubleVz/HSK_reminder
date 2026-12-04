import type { ReactElement } from 'react';
import { Outlet } from 'react-router-dom';

export function FocusLayout(): ReactElement {
  return (
    <div className="flex min-h-screen w-screen items-center justify-center bg-background p-6 text-foreground">
      <Outlet />
    </div>
  );
}
