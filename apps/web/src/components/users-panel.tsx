"use client";

import { ROLE_LABEL, ROLES, type Role } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, MoreHorizontal, Plus, Search } from "lucide-react";
import { useDeferredValue, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
import { dateTime, fullName, qs } from "@/lib/format";
import { useMe, useSession } from "@/lib/session";
import type { UserAccount } from "@/lib/types";

/** Tenant roles only: Super Administrators are platform users, created with the create-super-admin script. */
const TENANT_ROLES = ROLES.filter((r) => r !== "SUPER_ADMIN");

/** Users of the tenant (UI-7): create, edit, deactivate, reset password. The API returns the list whole. */
export function UsersPanel() {
  const me = useMe();
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [role, setRole] = useState<Role | "">("");
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search.trim().toLowerCase());
  const [editing, setEditing] = useState<UserAccount | "new" | null>(null);
  const [password, setPassword] = useState<{ user: UserAccount; temporaryPassword: string } | null>(null);
  const tz = me.tenant?.timezone;
  // SUPER_ADMIN has no tenant (0004): the screen works on the tenant picked in the sidebar.
  const needsTenant = me.role === "SUPER_ADMIN" && !tenantId;
  const users = useQuery({
    queryKey: ["users", tenantId, role],
    queryFn: () => api<UserAccount[]>("GET", `/users${qs({ role, tenantId })}`),
    enabled: !needsTenant,
  });

  const update = useMutation({
    mutationFn: ({ user, body }: { user: UserAccount; body: object }) => api("PATCH", `/users/${user.id}`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["users"] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the user"),
  });
  const reset = useMutation({
    mutationFn: (user: UserAccount) => api<{ temporaryPassword: string }>("POST", `/users/${user.id}/reset-password`),
    onSuccess: (res, user) => {
      setPassword({ user, temporaryPassword: res.temporaryPassword });
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not reset the password"),
  });

  // Search is on the loaded list: a tenant's users come back whole, not paged (WEB-UI § 5).
  const rows = (users.data ?? []).filter(
    (u) => !term || [u.firstName, u.lastName, u.username, u.email].some((v) => v?.toLowerCase().includes(term)),
  );

  if (needsTenant) {
    return <Card className="py-16 text-center text-muted-foreground">Pick a tenant in the sidebar to manage its users.</Card>;
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search users"
            placeholder="Search by name, username or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-10 rounded-full pl-9"
          />
        </div>
        <NativeSelect aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role | "")}>
          <NativeSelectOption value="">All roles</NativeSelectOption>
          {TENANT_ROLES.map((r) => (
            <NativeSelectOption key={r} value={r}>
              {ROLE_LABEL[r]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button className="ml-auto" onClick={() => setEditing("new")}>
          <Plus /> New user
        </Button>
      </div>
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Last login</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.isPending && (
              <TableRow>
                <TableCell colSpan={5} className="pl-4">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            )}
            {rows.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="pl-4">
                  <div className="font-medium">{fullName(u)}</div>
                  <div className="text-xs text-muted-foreground">{[u.username, u.email].filter(Boolean).join(" · ")}</div>
                </TableCell>
                <TableCell>{ROLE_LABEL[u.role]}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusBadge tone={u.isActive ? "success" : "neutral"}>{u.isActive ? "Active" : "Inactive"}</StatusBadge>
                    {u.isActive && u.mustChangePassword && <StatusBadge tone="warning">Temporary password</StatusBadge>}
                  </div>
                </TableCell>
                <TableCell className="hidden lg:table-cell">{u.lastLoginAt ? dateTime(u.lastLoginAt, tz) : "Never"}</TableCell>
                <TableCell className="pr-3 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`Actions for ${fullName(u)}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(u)}>Edit</DropdownMenuItem>
                      {/* The API refuses these on yourself; hide them rather than offer an error. */}
                      {u.id !== me.id && (
                        <>
                          <DropdownMenuItem onSelect={() => reset.mutate(u)}>Reset password</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() =>
                              update.mutate(
                                { user: u, body: { isActive: !u.isActive } },
                                { onSuccess: () => toast.success(`${fullName(u)} ${u.isActive ? "deactivated" : "reactivated"}`) },
                              )
                            }
                          >
                            {u.isActive ? "Deactivate" : "Reactivate"}
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
            {users.data && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                  {term || role ? "No users match." : "No users yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      {editing && (
        <UserDialog
          user={editing === "new" ? undefined : editing}
          isSelf={editing !== "new" && editing.id === me.id}
          onClose={() => setEditing(null)}
          onCreated={(res) => setPassword(res)}
        />
      )}
      {password && <PasswordDialog {...password} onClose={() => setPassword(null)} />}
    </>
  );
}

/** Create or edit a user. A new user gets a temporary password from the API, shown once (0005). */
function UserDialog({
  user,
  isSelf,
  onClose,
  onCreated,
}: {
  user?: UserAccount;
  isSelf: boolean;
  onClose: () => void;
  onCreated: (res: { user: UserAccount; temporaryPassword: string }) => void;
}) {
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    // Edit returns the user; create returns the user plus the temporary password.
    mutationFn: async (body: object) => {
      if (!user) return api<{ user: UserAccount; temporaryPassword: string }>("POST", "/users", body);
      await api<UserAccount>("PATCH", `/users/${user.id}`, body);
      return null;
    },
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      // A new technician shows up in the crew pickers straight away.
      void qc.invalidateQueries({ queryKey: ["people"] });
      if (created) onCreated(created);
      else toast.success("User saved");
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not save the user"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim() || null;
    if (!value("username") && !value("email")) return setError("Enter a username or an email: the user logs in with either.");
    const body = {
      firstName: value("firstName"),
      lastName: value("lastName"),
      username: value("username"),
      email: value("email"),
      mobileNumber: value("mobileNumber"),
      position: value("position"),
      // You cannot change your own role (the API refuses it).
      ...(isSelf ? {} : { role: value("role") }),
    };
    save.mutate(user ? body : { ...body, tenantId: tenantId ?? undefined });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{user ? `Edit ${fullName(user)}` : "New user"}</DialogTitle>
          <DialogDescription>
            {user ? "Changes apply from the user's next request." : "The user gets a temporary password and must change it at first login."}
          </DialogDescription>
        </DialogHeader>
        <form id="user-form" onSubmit={submit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" htmlFor="firstName">
              <Input id="firstName" name="firstName" required maxLength={100} defaultValue={user?.firstName} />
            </Field>
            <Field label="Last name" htmlFor="lastName">
              <Input id="lastName" name="lastName" required maxLength={100} defaultValue={user?.lastName} />
            </Field>
            <Field label="Role" htmlFor="role" className="sm:col-span-2">
              <NativeSelect id="role" name="role" required disabled={isSelf} defaultValue={user?.role ?? ""} className="w-full!">
                <NativeSelectOption value="" disabled>
                  Choose a role
                </NativeSelectOption>
                {TENANT_ROLES.map((r) => (
                  <NativeSelectOption key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Username" htmlFor="username">
              <Input
                id="username"
                name="username"
                maxLength={50}
                pattern="[a-zA-Z0-9._\-]{3,50}"
                title="3 to 50 letters, digits, dots, dashes or underscores"
                defaultValue={user?.username ?? ""}
              />
            </Field>
            <Field label="Email" htmlFor="email">
              <Input id="email" name="email" type="email" maxLength={254} defaultValue={user?.email ?? ""} />
            </Field>
            <Field label="Mobile (optional)" htmlFor="mobileNumber">
              <Input id="mobileNumber" name="mobileNumber" maxLength={30} defaultValue={user?.mobileNumber ?? ""} />
            </Field>
            <Field label="Position (optional)" htmlFor="position">
              <Input id="position" name="position" maxLength={100} defaultValue={user?.position ?? ""} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">Enter a username, an email, or both: the user logs in with either.</p>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : user ? "Save" : "Create user"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The temporary password, shown once: the API never returns it again (0005). */
function PasswordDialog({ user, temporaryPassword, onClose }: { user: UserAccount; temporaryPassword: string; onClose: () => void }) {
  const login = user.username ?? user.email;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Temporary password for {fullName(user)}</DialogTitle>
          <DialogDescription>Give it to the user. It is shown only now; they must change it when they first log in.</DialogDescription>
        </DialogHeader>
        <dl className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">Log in with</dt>
            <dd className="font-medium">{login}</dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">Temporary password</dt>
            <dd className="flex items-center gap-2">
              <code className="rounded-md bg-muted px-2 py-1 font-mono">{temporaryPassword}</code>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Copy password"
                onClick={() =>
                  void navigator.clipboard.writeText(temporaryPassword).then(
                    () => toast.success("Copied"),
                    () => toast.error("Could not copy; select the text instead"),
                  )
                }
              >
                <Copy />
              </Button>
            </dd>
          </div>
        </dl>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
