// Tests that change settings must not wipe what a person saved on this machine.
// save() takes a copy of every setting before the test starts, restore() puts exactly that copy back afterwards.
const prisma = require('../../src/db');

let saved = null;

module.exports = {
  async save() {
    saved = await prisma.setting.findMany();
  },
  async restore() {
    if (!saved) return;
    await prisma.setting.deleteMany({});
    if (saved.length) {
      await prisma.setting.createMany({ data: saved.map(({ key, value, encrypted }) => ({ key, value, encrypted })) });
    }
  },
};
