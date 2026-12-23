'use strict';

const Service = require('webos-service');
const { read } = require('./reader');
const service = new Service(require('./package.json').name);

let active = 0;
service.register('read', async message => {
  if (active >= 2) {
    message.respond({ returnValue: false, errorText: 'The reader is busy. Try again in a moment.' });
    return;
  }
  active++;
  try {
    const result = await read(message.payload && message.payload.url);
    message.respond(result);
  } finally {
    active--;
  }
});
