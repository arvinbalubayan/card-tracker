'use strict';

/**
 * A test environment that runs one test file in a given time zone:
 *
 *   /**
 *    * @jest-environment ./test/timeZoneEnvironment.js
 *    * @jest-environment-options {"timeZone": "America/New_York"}
 *    *\/
 *
 * Tests can't switch zones themselves: jest gives them a copy of process.env, and only the real
 * one changes the zone V8 uses. This runs outside the sandbox, sets it for the file, and puts the
 * worker's zone back afterwards.
 */
const NativeEnvironment = require('jest-expo/src/preset/nativeEnvironment');

class TimeZoneEnvironment extends NativeEnvironment {
  constructor(config, context) {
    super(config, context);
    this.timeZone = config.projectConfig.testEnvironmentOptions?.timeZone;
    this.previousTimeZone = process.env.TZ;
  }

  async setup() {
    if (this.timeZone) process.env.TZ = this.timeZone;
    await super.setup();
  }

  async teardown() {
    await super.teardown();
    if (this.previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = this.previousTimeZone;
  }
}

module.exports = TimeZoneEnvironment;
