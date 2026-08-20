import User from '../models/User.js';

const allowedRoles = new Set(['user', 'manager', 'admin']);

export const getAllUsers = async (req, res) => {
  const users = await User.find({}).select('-password');
  return res.json(users);
};

export const updateUserRole = async (req, res) => {
  const { role } = req.body;

  if (!allowedRoles.has(role)) {
    return res.status(400).json({
      message: 'Invalid role. Choose user, manager, or admin.',
    });
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { role },
    { new: true, runValidators: true }
  ).select('-password');

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  return res.json(user);
};

export const getUserProfile = async (req, res) => {
  const user = await User.findById(req.user._id).select('-password');

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  return res.json(user);
};
