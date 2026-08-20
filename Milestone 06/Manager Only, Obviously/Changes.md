# ExpenseApp RBAC Changes

## Role Gap Audit

The baseline audit reviewed each authenticated route before applying the fix. The starter repository attached only `protect` to the sensitive routes, so a valid regular-user token reached every controller below. The vulnerable actions and baseline responses were:

| HTTP method | Endpoint | Action a regular user could perform | Baseline response | Required restriction |
|---|---|---|---:|---|
| `GET` | `/api/expenses` | View every employee's expense | 200 | Manager or admin |
| `PUT` | `/api/expenses/:id/approve` | Approve any expense, including their own | 200 | Manager or admin |
| `PUT` | `/api/expenses/:id/reject` | Reject any expense | 200 | Manager or admin |
| `DELETE` | `/api/expenses/:id` | Delete any expense | 200 | Admin only |
| `GET` | `/api/users` | List all users | 200 | Admin only |
| `PUT` | `/api/users/:id/role` | Promote any user or change their own role | 200 | Admin only |
| `PUT` | `/api/expenses/:id` | Edit another user's expense | 200 | Owner or admin |

Submitting an expense, viewing the current user's expenses, and viewing the current user's profile remain available to all authenticated roles by design.

## Checkpoint 1 — Role in the User Model and JWT

The `User` model already declared a role field, but the model file lacked its `mongoose` import. The role enum is now explicit and defaults to `user`:

```js
role: {
  type: String,
  enum: ['user', 'manager', 'admin'],
  default: 'user',
}
```

The original login and signup token payloads contained only `userId` and `email`. Consequently, a role middleware reading `req.user.role` could not enforce permissions from the token. Both token-generation paths now sign `role` alongside the identity claims. The authentication middleware then loads the current user from the database, including the role, before allowing the request to continue.

## Checkpoint 2 — Role Middleware Existence

No reusable role middleware existed in the starter repository. Every protected route used authentication only. The new `middleware/roleMiddleware.js` exports a factory function, `requireRole(...allowedRoles)`, which returns `401` when no authenticated user is present and `403` when the authenticated user's role is not in the allow-list.

## Checkpoint 3 — Route Protection Coverage

| Route | Sensitive? | Currently restricted before fix? | Should be restricted to |
|---|---|---|---|
| `POST /api/expenses` | No | Authentication only | User, manager, admin |
| `GET /api/expenses/mine` | No | Authentication only | User, manager, admin |
| `GET /api/expenses` | Yes | No | Manager, admin |
| `PUT /api/expenses/:id` | Yes | No ownership check | Owner or admin |
| `PUT /api/expenses/:id/approve` | Yes | No | Manager, admin |
| `PUT /api/expenses/:id/reject` | Yes | No | Manager, admin |
| `DELETE /api/expenses/:id` | Yes | No | Admin |
| `GET /api/users` | Yes | No | Admin |
| `PUT /api/users/:id/role` | Yes | No | Admin |
| `GET /api/users/me` | No | Authentication only | User, manager, admin |

## Checkpoint 4 — Ownership Gaps

`PUT /api/expenses/:id` originally called `findByIdAndUpdate` without loading the expense or comparing `submittedBy` with the requesting user. User A could therefore edit User B's expense. The updated controller loads the expense, returns `404` when it does not exist, and permits content changes only when the requester owns the expense or is an administrator. Managers retain approval and rejection authority but cannot edit the content of another user's expense.

The delete endpoint is admin-only according to the access model. Its route-level authorization therefore prevents regular users and managers from deleting any record; administrators may delete records system-wide.

## Root Cause Analysis

| Vulnerability | Location | Missing control | Impact |
|---|---|---|---|
| All-expense disclosure | `routes/expenseRoutes.js` | `requireRole('manager', 'admin')` on `GET /` | Any employee could inspect all submitted expenses. |
| Unauthorized approval | `routes/expenseRoutes.js` | `requireRole('manager', 'admin')` on `PUT /:id/approve` | Any employee could approve an expense and alter its business state. |
| Unauthorized rejection | `routes/expenseRoutes.js` | `requireRole('manager', 'admin')` on `PUT /:id/reject` | Any employee could reject an expense. |
| Unauthorized deletion | `routes/expenseRoutes.js` | `requireRole('admin')` on `DELETE /:id` | Any employee could permanently remove expense data. |
| User-directory disclosure | `routes/userRoutes.js` | `requireRole('admin')` on `GET /` | Any employee could enumerate all users. |
| Role escalation | `routes/userRoutes.js` | `requireRole('admin')` on `PUT /:id/role` | Any employee could promote themselves or another user. |
| Cross-user modification | `controllers/expenseController.js` | Ownership comparison before update | Any employee could edit another user's expense content. |
| Unenforceable role checks | `controllers/authController.js` and `middleware/authMiddleware.js` | Role absent from JWT and not loaded onto `req.user` | Authorization could not reliably identify the requester's role. |

## Access Model

| Action | Endpoint | Allowed roles | Implemented control |
|---|---|---|---|
| Submit an expense | `POST /api/expenses` | User, manager, admin | `protect` plus explicit all-role allow-list |
| View own expenses | `GET /api/expenses/mine` | User, manager, admin | `protect` |
| View all expenses | `GET /api/expenses` | Manager, admin | `protect`, `requireRole('manager', 'admin')` |
| Approve an expense | `PUT /api/expenses/:id/approve` | Manager, admin | `protect`, `requireRole('manager', 'admin')` |
| Reject an expense | `PUT /api/expenses/:id/reject` | Manager, admin | `protect`, `requireRole('manager', 'admin')` |
| Delete an expense | `DELETE /api/expenses/:id` | Admin | `protect`, `requireRole('admin')` |
| View all users | `GET /api/users` | Admin | `protect`, `requireRole('admin')` |
| Change a user's role | `PUT /api/users/:id/role` | Admin | `protect`, `requireRole('admin')` |
| View own profile | `GET /api/users/me` | User, manager, admin | `protect` |
| Edit an expense | `PUT /api/expenses/:id` | Owner or admin | Ownership check in controller; only editable fields are accepted |

## What I Fixed

The vulnerable route definitions used authentication only:

```js
router.put('/:id/approve', protect, approveExpense);
router.delete('/:id', protect, deleteExpense);
router.put('/:id/role', protect, updateUserRole);
```

They now require the appropriate role after authentication:

```js
router.put('/:id/approve', protect, requireRole('manager', 'admin'), approveExpense);
router.delete('/:id', protect, requireRole('admin'), deleteExpense);
router.put('/:id/role', protect, requireRole('admin'), updateUserRole);
```

The new role middleware is reusable and composable:

```js
const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Not authenticated.' });
  }

  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json({
      message: `Access denied. Required: ${allowedRoles.join(' or ')}.`,
    });
  }

  return next();
};
```

The user model now imports Mongoose and validates roles. Login and signup include the role in the JWT. Authentication rejects missing users and malformed tokens without falling through to send a second response. User role updates validate the role enum and never return passwords.

## Verification Results

The eight scenarios were executed against an isolated in-memory MongoDB instance using the real Express routes, middleware, controllers, JWT login flow, and seeded role identities. All eight assertions passed.

| # | Scenario | Token used | Expected status | Actual status | Screenshot |
|---:|---|---|---:|---:|---|
| 1 | Regular user approves an expense | user | 403 | 403 | `screenshots/01-user-approve.png` |
| 2 | Regular user deletes an expense | user | 403 | 403 | `screenshots/02-user-delete.png` |
| 3 | Regular user changes a user's role | user | 403 | 403 | `screenshots/03-user-role.png` |
| 4 | Regular user edits another user's expense | user | 403 | 403 | `screenshots/04-user-edit-other.png` |
| 5 | Manager approves an expense | manager | 200 | 200 | `screenshots/05-manager-approve.png` |
| 6 | Manager changes a user's role | manager | 403 | 403 | `screenshots/06-manager-role.png` |
| 7 | Admin deletes an expense | admin | 200 | 200 | `screenshots/07-admin-delete.png` |
| 8 | Admin changes a user's role | admin | 200 | 200 | `screenshots/08-admin-role.png` |

## Live Deployment

The repository is verified locally against `http://localhost:3000`. No external deployment URL was supplied with the starter archive.

