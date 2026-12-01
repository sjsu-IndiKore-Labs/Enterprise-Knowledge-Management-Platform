'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Permission } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/AuthContext';
import { hasPermission } from '@/lib/permissions';

/**
 * Hides an admin page from people without the permission. This is a hint, not protection: the API still
 * answers 403 to everything admin-only (contracts/auth.md), so typing the URL shows this panel and nothing leaks.
 */
export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const { user } = useAuth();
  if (hasPermission(user, permission)) return <>{children}</>;
  return (
    <section className="mx-auto max-w-lg rounded-xl border border-dashed border-line p-10 text-center">
      <h1 className="text-xl font-semibold">You don&apos;t have access to this page</h1>
      <p className="mt-2 text-sm text-muted">
        Only administrators can open it. If you think you should, ask the admin of your company.
      </p>
      <Link href="/chat" className="btn btn-primary mt-5">
        Back to the assistant
      </Link>
    </section>
  );
}
