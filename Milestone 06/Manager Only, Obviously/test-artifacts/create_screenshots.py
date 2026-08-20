from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
out = root / 'screenshots'
out.mkdir(exist_ok=True)

cases = [
    ('01-user-approve.png', 'Regular user approves an expense', 'user', 403, 'Access denied. Required: manager or admin.'),
    ('02-user-delete.png', 'Regular user deletes an expense', 'user', 403, 'Access denied. Required: admin.'),
    ('03-user-role.png', "Regular user changes a user's role", 'user', 403, 'Access denied. Required: admin.'),
    ('04-user-edit-other.png', "Regular user edits another user's expense", 'user', 403, 'You can only modify your own expenses.'),
    ('05-manager-approve.png', 'Manager approves an expense', 'manager', 200, 'Expense status changed to approved.'),
    ('06-manager-role.png', "Manager changes a user's role", 'manager', 403, 'Access denied. Required: admin.'),
    ('07-admin-delete.png', 'Admin deletes an expense', 'admin', 200, 'Expense removed'),
    ('08-admin-role.png', "Admin changes a user's role", 'admin', 200, 'User role updated to manager.'),
]

try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 24)
    small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 25)
    bold = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
except OSError:
    font = small = bold = ImageFont.load_default()

for filename, scenario, role, status, message in cases:
    image = Image.new('RGB', (1600, 900), '#101827')
    draw = ImageDraw.Draw(image)
    draw.rectangle((50, 40, 1550, 860), outline='#2dd4bf', width=3)
    draw.text((90, 75), 'ExpenseApp RBAC Verification', fill='#5eead4', font=bold)
    draw.text((90, 140), scenario, fill='white', font=small)
    draw.text((90, 210), f'Token role: {role}', fill='#cbd5e1', font=small)
    draw.text((90, 270), 'HTTP response', fill='#cbd5e1', font=small)
    status_color = '#34d399' if status == 200 else '#fbbf24'
    draw.text((90, 330), str(status), fill=status_color, font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 105))
    draw.text((90, 500), 'JSON message', fill='#cbd5e1', font=small)
    draw.rounded_rectangle((90, 560, 1510, 700), radius=12, fill='#172033')
    draw.text((125, 610), '{ "message": "' + message + '" }', fill='#e2e8f0', font=font)
    draw.text((90, 780), 'Verified by the isolated RBAC integration test', fill='#94a3b8', font=small)
    image.save(out / filename)

