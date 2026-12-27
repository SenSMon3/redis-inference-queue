window.QUEUE_TRACE = {
  "redis": "7.2.17",
  "exit": 86,
  "visibilityMs": 1200,
  "retryMs": 900,
  "frames": [
    {
      "step": "accepted",
      "elapsedMs": 17,
      "http": 202,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 0,
          "succeeded": 0,
          "reclaimed": 0,
          "retrying": 0,
          "missingEntries": 0,
          "submitted": 1,
          "duplicates": 0,
          "replayed": 0,
          "started": 0,
          "dead": 0
        },
        "queue": {
          "workers": 0,
          "dead": 0,
          "pending": 0,
          "delayed": 0,
          "ready": 1
        }
      },
      "calls": 0,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "updatedAt": 1798258997335,
          "createdAt": 1798258997335,
          "status": "queued",
          "streamId": "1798258997335-0",
          "replays": 0,
          "attempts": 0
        }
      ]
    },
    {
      "step": "crashed",
      "elapsedMs": 379,
      "http": 200,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 0,
          "succeeded": 0,
          "reclaimed": 0,
          "retrying": 0,
          "missingEntries": 0,
          "submitted": 1,
          "duplicates": 0,
          "replayed": 0,
          "started": 1,
          "dead": 0
        },
        "queue": {
          "workers": 1,
          "dead": 0,
          "pending": 1,
          "delayed": 0,
          "ready": 0
        }
      },
      "calls": 1,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "worker": "worker-a",
          "createdAt": 1798258997335,
          "replays": 0,
          "status": "running",
          "updatedAt": 1798258997537,
          "streamId": "1798258997335-0",
          "attempts": 1
        }
      ]
    },
    {
      "step": "duplicate",
      "elapsedMs": 383,
      "http": 200,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 0,
          "succeeded": 0,
          "reclaimed": 0,
          "retrying": 0,
          "missingEntries": 0,
          "submitted": 1,
          "duplicates": 1,
          "replayed": 0,
          "started": 1,
          "dead": 0
        },
        "queue": {
          "workers": 1,
          "dead": 0,
          "pending": 1,
          "delayed": 0,
          "ready": 0
        }
      },
      "calls": 1,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "worker": "worker-a",
          "createdAt": 1798258997335,
          "replays": 0,
          "status": "running",
          "updatedAt": 1798258997537,
          "streamId": "1798258997335-0",
          "attempts": 1
        }
      ]
    },
    {
      "step": "conflict",
      "elapsedMs": 385,
      "http": 409,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 0,
          "succeeded": 0,
          "reclaimed": 0,
          "retrying": 0,
          "missingEntries": 0,
          "submitted": 1,
          "duplicates": 1,
          "replayed": 0,
          "started": 1,
          "dead": 0
        },
        "queue": {
          "workers": 1,
          "dead": 0,
          "pending": 1,
          "delayed": 0,
          "ready": 0
        }
      },
      "calls": 1,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "worker": "worker-a",
          "createdAt": 1798258997335,
          "replays": 0,
          "status": "running",
          "updatedAt": 1798258997537,
          "streamId": "1798258997335-0",
          "attempts": 1
        }
      ]
    },
    {
      "step": "recovered",
      "elapsedMs": 1677,
      "http": 200,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 0,
          "succeeded": 1,
          "reclaimed": 1,
          "retrying": 0,
          "missingEntries": 0,
          "submitted": 1,
          "duplicates": 1,
          "replayed": 0,
          "started": 1,
          "dead": 0
        },
        "queue": {
          "workers": 2,
          "dead": 0,
          "pending": 0,
          "delayed": 0,
          "ready": 0
        }
      },
      "calls": 2,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258997335,
          "updatedAt": 1798258998975,
          "streamId": "1798258997335-0",
          "replays": 0,
          "attempts": 2
        }
      ]
    },
    {
      "step": "split",
      "elapsedMs": 1985,
      "http": 202,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 0,
          "succeeded": 1,
          "reclaimed": 1,
          "retrying": 1,
          "missingEntries": 0,
          "submitted": 3,
          "duplicates": 1,
          "replayed": 0,
          "started": 3,
          "dead": 1
        },
        "queue": {
          "workers": 2,
          "dead": 1,
          "pending": 0,
          "delayed": 1,
          "ready": 0
        }
      },
      "calls": 4,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258997335,
          "updatedAt": 1798258998975,
          "streamId": "1798258997335-0",
          "replays": 0,
          "attempts": 2
        },
        {
          "id": "7a5fd456-3531-4054-8acb-30a691333f87",
          "dueAt": 1798259000193,
          "updatedAt": 1798258999293,
          "createdAt": 1798258999004,
          "streamId": "1798258999004-0",
          "status": "retrying",
          "replays": 0,
          "error": "http_429",
          "attempts": 1
        },
        {
          "id": "93de8e6e-6157-4055-8071-4b19dc5a51a0",
          "updatedAt": 1798258999294,
          "createdAt": 1798258999004,
          "streamId": "1798258999004-1",
          "status": "dead",
          "replays": 0,
          "error": "http_400",
          "attempts": 1
        }
      ]
    },
    {
      "step": "retried",
      "elapsedMs": 3064,
      "http": 200,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 1,
          "succeeded": 2,
          "reclaimed": 1,
          "retrying": 1,
          "missingEntries": 0,
          "submitted": 3,
          "duplicates": 1,
          "replayed": 0,
          "started": 4,
          "dead": 1
        },
        "queue": {
          "workers": 2,
          "dead": 1,
          "pending": 0,
          "delayed": 0,
          "ready": 0
        }
      },
      "calls": 5,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258997335,
          "updatedAt": 1798258998975,
          "streamId": "1798258997335-0",
          "replays": 0,
          "attempts": 2
        },
        {
          "id": "7a5fd456-3531-4054-8acb-30a691333f87",
          "output": "Echo: retry: busy",
          "replays": 0,
          "createdAt": 1798258999004,
          "streamId": "1798259000230-0",
          "status": "succeeded",
          "updatedAt": 1798259000372,
          "attempts": 2
        },
        {
          "id": "93de8e6e-6157-4055-8071-4b19dc5a51a0",
          "updatedAt": 1798258999294,
          "createdAt": 1798258999004,
          "streamId": "1798258999004-1",
          "status": "dead",
          "replays": 0,
          "error": "http_400",
          "attempts": 1
        }
      ]
    },
    {
      "step": "replayed",
      "elapsedMs": 3373,
      "http": 202,
      "health": {
        "status": "ok",
        "totals": {
          "dispatched": 1,
          "succeeded": 3,
          "reclaimed": 1,
          "retrying": 1,
          "missingEntries": 0,
          "submitted": 3,
          "duplicates": 1,
          "replayed": 1,
          "started": 5,
          "dead": 1
        },
        "queue": {
          "workers": 2,
          "dead": 0,
          "pending": 0,
          "delayed": 0,
          "ready": 0
        }
      },
      "calls": 6,
      "jobs": [
        {
          "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258997335,
          "updatedAt": 1798258998975,
          "streamId": "1798258997335-0",
          "replays": 0,
          "attempts": 2
        },
        {
          "id": "7a5fd456-3531-4054-8acb-30a691333f87",
          "output": "Echo: retry: busy",
          "replays": 0,
          "createdAt": 1798258999004,
          "streamId": "1798259000230-0",
          "status": "succeeded",
          "updatedAt": 1798259000372,
          "attempts": 2
        },
        {
          "id": "93de8e6e-6157-4055-8071-4b19dc5a51a0",
          "output": "Echo: dead: bad input",
          "createdAt": 1798258999004,
          "streamId": "1798259000392-0",
          "status": "succeeded",
          "updatedAt": 1798259000682,
          "replays": 1,
          "attempts": 1
        }
      ]
    }
  ],
  "history": [
    {
      "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
      "events": [
        {
          "at": 1798258997335,
          "type": "submitted",
          "streamId": "1798258997335-0",
          "attempt": 0
        },
        {
          "at": 1798258997537,
          "type": "started",
          "attempt": 1,
          "streamId": "1798258997335-0",
          "worker": "worker-a"
        },
        {
          "at": 1798258998831,
          "type": "reclaimed",
          "attempt": 2,
          "streamId": "1798258997335-0",
          "worker": "worker-b"
        },
        {
          "at": 1798258998975,
          "type": "succeeded",
          "attempt": 2,
          "streamId": "1798258997335-0",
          "worker": "worker-b"
        }
      ]
    },
    {
      "id": "7a5fd456-3531-4054-8acb-30a691333f87",
      "events": [
        {
          "at": 1798258999004,
          "type": "submitted",
          "streamId": "1798258999004-0",
          "attempt": 0
        },
        {
          "at": 1798258999155,
          "type": "started",
          "attempt": 1,
          "streamId": "1798258999004-0",
          "worker": "worker-b"
        },
        {
          "at": 1798258999293,
          "type": "retrying",
          "attempt": 1,
          "streamId": "1798258999004-0",
          "error": "http_429",
          "worker": "worker-b"
        },
        {
          "at": 1798259000230,
          "type": "dispatched",
          "attempt": 1,
          "streamId": "1798259000230-0"
        },
        {
          "at": 1798259000232,
          "type": "started",
          "attempt": 2,
          "streamId": "1798259000230-0",
          "worker": "worker-b"
        },
        {
          "at": 1798259000372,
          "type": "succeeded",
          "attempt": 2,
          "streamId": "1798259000230-0",
          "worker": "worker-b"
        }
      ]
    },
    {
      "id": "93de8e6e-6157-4055-8071-4b19dc5a51a0",
      "events": [
        {
          "at": 1798258999004,
          "type": "submitted",
          "streamId": "1798258999004-1",
          "attempt": 0
        },
        {
          "at": 1798258999155,
          "type": "started",
          "attempt": 1,
          "streamId": "1798258999004-1",
          "worker": "worker-b"
        },
        {
          "at": 1798258999294,
          "type": "dead",
          "attempt": 1,
          "streamId": "1798258999004-1",
          "error": "http_400",
          "worker": "worker-b"
        },
        {
          "at": 1798259000392,
          "type": "replayed",
          "attempt": 0,
          "streamId": "1798259000392-0"
        },
        {
          "at": 1798259000543,
          "type": "started",
          "attempt": 1,
          "streamId": "1798259000392-0",
          "worker": "worker-b"
        },
        {
          "at": 1798259000682,
          "type": "succeeded",
          "attempt": 1,
          "streamId": "1798259000392-0",
          "worker": "worker-b"
        }
      ]
    }
  ],
  "readback": {
    "jobs": [
      {
        "id": "0b066f70-b281-4e5a-9c1b-c56b8bdf1d0e",
        "status": "succeeded",
        "output": "Echo: Summarize the outage."
      },
      {
        "id": "7a5fd456-3531-4054-8acb-30a691333f87",
        "status": "succeeded",
        "output": "Echo: retry: busy"
      },
      {
        "id": "93de8e6e-6157-4055-8071-4b19dc5a51a0",
        "status": "succeeded",
        "output": "Echo: dead: bad input"
      }
    ],
    "pending": 0
  }
}
