import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import express from 'express';
import supertest from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import authRoutes from '../routes/authRoutes.js';
import expenseRoutes from '../routes/expenseRoutes.js';
import userRoutes from '../routes/userRoutes.js';
import User from '../models/User.js';
import Expense from '../models/Expense.js';

const mongoServer = await MongoMemoryServer.create();
process.env.MONGO_URI = mongoServer.getUri();
process.env.JWT_SECRET = 'integration-test-secret';
await mongoose.connect(process.env.MONGO_URI);

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/users', userRoutes);

const request = supertest(app);

const users = await User.create([
  { name: 'Admin User', email: 'admin@expenseapp.io', password: 'admin123', role: 'admin' },
  { name: 'Manager User', email: 'manager@expenseapp.io', password: 'manager123', role: 'manager' },
  { name: 'Regular User', email: 'user@expenseapp.io', password: 'user123', role: 'user' },
]);

const [admin, manager, regularUser] = users;
const [regularExpense, colleagueExpense] = await Expense.create([
  { title: 'Regular expense', amount: 25, category: 'supplies', submittedBy: regularUser._id },
  { title: 'Colleague expense', amount: 50, category: 'meals', submittedBy: manager._id },
]);

const login = async (email, password) => {
  const response = await request.post('/api/auth/login').send({ email, password });
  assert.equal(response.status, 200);
  assert.equal(typeof response.body.token, 'string');
  return response.body.token;
};

const userToken = await login('user@expenseapp.io', 'user123');
const managerToken = await login('manager@expenseapp.io', 'manager123');
const adminToken = await login('admin@expenseapp.io', 'admin123');

const results = [];
const check = async (name, expectedStatus, responsePromise) => {
  const response = await responsePromise;
  assert.equal(response.status, expectedStatus, `${name}: ${response.status} !== ${expectedStatus}`);
  results.push({ name, expectedStatus, actualStatus: response.status, body: response.body });
  return response;
};

await check(
  'Regular user approves an expense',
  403,
  request.put(`/api/expenses/${regularExpense._id}/approve`).set('Authorization', `Bearer ${userToken}`)
);
await check(
  'Regular user deletes an expense',
  403,
  request.delete(`/api/expenses/${regularExpense._id}`).set('Authorization', `Bearer ${userToken}`)
);
await check(
  "Regular user changes a user's role",
  403,
  request.put(`/api/users/${regularUser._id}/role`).set('Authorization', `Bearer ${userToken}`).send({ role: 'admin' })
);
await check(
  "Regular user edits another user's expense",
  403,
  request.put(`/api/expenses/${colleagueExpense._id}`).set('Authorization', `Bearer ${userToken}`).send({ amount: 9999 })
);
await check(
  'Manager approves an expense',
  200,
  request.put(`/api/expenses/${regularExpense._id}/approve`).set('Authorization', `Bearer ${managerToken}`)
);
await check(
  "Manager changes a user's role",
  403,
  request.put(`/api/users/${regularUser._id}/role`).set('Authorization', `Bearer ${managerToken}`).send({ role: 'admin' })
);
await check(
  'Admin deletes an expense',
  200,
  request.delete(`/api/expenses/${colleagueExpense._id}`).set('Authorization', `Bearer ${adminToken}`)
);
await check(
  "Admin changes a user's role",
  200,
  request.put(`/api/users/${regularUser._id}/role`).set('Authorization', `Bearer ${adminToken}`).send({ role: 'manager' })
);

const updatedUser = await User.findById(regularUser._id);
assert.equal(updatedUser.role, 'manager');
const unchangedColleagueExpense = await Expense.findById(colleagueExpense._id);
assert.equal(unchangedColleagueExpense, null);

console.log(JSON.stringify({ passed: results.length, results }, null, 2));
await mongoose.disconnect();
await mongoServer.stop();

