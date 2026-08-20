# Access Control Investigation and Fixes

## Investigation before the fix

The starter application authenticated both accounts successfully, but it did not authorize requests against individual events. I reproduced the behavior with two fresh accounts: Alice created a private event with no invitees, and Bob used a valid JWT to exercise the event endpoints.

| Checkpoint | Request as Bob | Starter result | Security impact |
|---|---|---:|---|
| 1 | `GET /api/events` | `200 OK`; Alice's private event was returned | Any authenticated user could enumerate private events. |
| 2 | `GET /api/events/:id` | `200 OK`; full event details were returned | A guessed/sequential event ID disclosed private metadata and the guest list. |
| 3 | `POST /api/events/:id/rsvp` | `200 OK`; Bob was added to `rsvps` | An uninvited user could join a private event. |
| 4 | `DELETE /api/events/:id` | `200 OK`; Alice's event was deleted | Any authenticated user could destroy another user's event. |
| 5 | Event detail UI | RSVP and delete controls rendered unconditionally | The frontend advertised actions that the current user was not allowed to perform. |

The first four observations were reproduced against the unmodified starter API by an automated two-account flow. The fifth issue was confirmed by tracing `EventDetail.jsx`: both action buttons were rendered without checking `event.isInvited`, `event.isCreator`, or RSVP state.

## Fixes applied

The backend now applies authorization at every event-specific boundary:

1. `GET /api/events` filters records to events where the authenticated user is the creator or their email appears in `invitedEmails`.
2. `GET /api/events/:id` returns `403 Forbidden` to users who are neither the creator nor an invitee, without returning event data.
3. `POST /api/events/:id/rsvp` requires an invitation and rejects a second RSVP from the same user with `400 Bad Request`.
4. `DELETE /api/events/:id` requires the authenticated user's ID to match `creatorId`; otherwise it returns `403 Forbidden`.
5. Event responses include `isCreator`, `isInvited`, and `isRSVPed` permission flags. The frontend uses those flags to render the RSVP action only for invited users who have not RSVP'ed and the delete action only for the creator.

The server remains the source of truth. Conditional rendering improves the user experience, but direct requests cannot bypass the backend checks.

## Validation after the fix

The fixed integration flow verified the following outcomes:

| Scenario | Expected secure result |
|---|---:|
| Bob lists Alice's private event | `200 OK` with an empty list |
| Bob requests Alice's event details | `403 Forbidden` with no event payload |
| Bob RSVPs to Alice's unshared event | `403 Forbidden`; no RSVP recorded |
| Bob deletes Alice's event | `403 Forbidden`; event remains intact |
| Bob RSVPs to an event he was invited to | `200 OK` |
| Bob repeats the RSVP | `400 Bad Request` |
| Alice deletes her own event | `200 OK` |

## Security principle

Authentication establishes identity; authorization determines which operations that identity may perform. A valid JWT therefore cannot be treated as permission to access every event. Each endpoint now checks the requesting user against the resource's ownership or invitation rules before returning data or mutating state.
