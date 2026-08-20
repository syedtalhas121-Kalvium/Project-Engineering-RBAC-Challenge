import express from 'express';
import { events } from '../data/store.js';
import { authMiddleware } from '../middleware/auth.js';

const router = express.Router();

router.use(authMiddleware);

const isCreator = (event, user) => event.creatorId === user.id;
const isInvited = (event, user) => event.invitedEmails.some(
    email => email.toLowerCase() === user.email.toLowerCase()
);
const canView = (event, user) => isCreator(event, user) || isInvited(event, user);

const serializeEvent = (event, user) => ({
    ...event,
    isCreator: isCreator(event, user),
    isInvited: isInvited(event, user),
    isRSVPed: event.rsvps.includes(user.id)
});

// Return only events the authenticated user owns or was invited to.
router.get('/', (req, res) => {
    const visibleEvents = events
        .filter(event => canView(event, req.user))
        .map(event => serializeEvent(event, req.user));

    res.json(visibleEvents);
});

router.post('/', (req, res) => {
    const { title, description, date, invitedEmails } = req.body;
    const newEvent = {
        id: Date.now().toString(),
        title,
        description,
        date,
        creatorId: req.user.id,
        invitedEmails: invitedEmails || [],
        rsvps: []
    };

    events.push(newEvent);
    console.log(`Invitations sent for event "${title}" to: ${newEvent.invitedEmails.join(', ')}`);
    res.status(201).json(serializeEvent(newEvent, req.user));
});

// Only the creator or an explicitly invited user may view event details.
router.get('/:id', (req, res) => {
    const event = events.find(e => e.id === req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (!canView(event, req.user)) {
        return res.status(403).json({ message: 'You are not allowed to view this event' });
    }

    res.json(serializeEvent(event, req.user));
});

// RSVP requires an invitation and may only be recorded once per user.
router.post('/:id/rsvp', (req, res) => {
    const event = events.find(e => e.id === req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (!isInvited(event, req.user)) {
        return res.status(403).json({ message: 'Only invited users can RSVP to this event' });
    }
    if (event.rsvps.includes(req.user.id)) {
        return res.status(400).json({ message: 'You have already RSVPed to this event' });
    }

    event.rsvps.push(req.user.id);
    res.json({ message: 'RSVP successful', event: serializeEvent(event, req.user) });
});

// Only the event creator may delete the event.
router.delete('/:id', (req, res) => {
    const index = events.findIndex(e => e.id === req.params.id);
    if (index === -1) return res.status(404).json({ message: 'Event not found' });

    const event = events[index];
    if (!isCreator(event, req.user)) {
        return res.status(403).json({ message: 'Only the event creator can delete this event' });
    }

    events.splice(index, 1);
    res.json({ message: 'Event deleted' });
});

export default router;
