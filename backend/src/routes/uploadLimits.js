const express = require('express');
const { limits } = require('../lib/uploads');

const router = express.Router();

// The allowed file types and the biggest size, so upload boxes can say so before a file is sent.
router.get('/', async (req, res, next) => {
  try {
    res.json(await limits());
  } catch (err) { next(err); }
});

module.exports = router;
