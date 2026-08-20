import Expense from '../models/Expense.js';

export const getAllExpenses = async (req, res) => {
  const expenses = await Expense.find({}).populate('submittedBy', 'name email');
  return res.json(expenses);
};

export const getMyExpenses = async (req, res) => {
  const expenses = await Expense.find({ submittedBy: req.user._id });
  return res.json(expenses);
};

export const createExpense = async (req, res) => {
  const { title, amount, category } = req.body;
  const expense = await Expense.create({
    title,
    amount,
    category,
    submittedBy: req.user._id,
  });
  return res.status(201).json(expense);
};

export const updateExpense = async (req, res) => {
  const expense = await Expense.findById(req.params.id);

  if (!expense) {
    return res.status(404).json({ message: 'Expense not found' });
  }

  const isOwner = expense.submittedBy.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';

  if (!isOwner && !isAdmin) {
    return res.status(403).json({
      message: 'You can only modify your own expenses.',
    });
  }

  const { title, amount, category } = req.body;
  if (title !== undefined) expense.title = title;
  if (amount !== undefined) expense.amount = amount;
  if (category !== undefined) expense.category = category;

  await expense.save();
  return res.json(expense);
};

export const approveExpense = async (req, res) => {
  const expense = await Expense.findByIdAndUpdate(
    req.params.id,
    { status: 'approved' },
    { new: true, runValidators: true }
  );

  if (!expense) {
    return res.status(404).json({ message: 'Expense not found' });
  }

  return res.json(expense);
};

export const rejectExpense = async (req, res) => {
  const expense = await Expense.findByIdAndUpdate(
    req.params.id,
    { status: 'rejected' },
    { new: true, runValidators: true }
  );

  if (!expense) {
    return res.status(404).json({ message: 'Expense not found' });
  }

  return res.json(expense);
};

export const deleteExpense = async (req, res) => {
  const expense = await Expense.findByIdAndDelete(req.params.id);

  if (!expense) {
    return res.status(404).json({ message: 'Expense not found' });
  }

  return res.json({ message: 'Expense removed' });
};

