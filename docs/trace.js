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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "updatedAt": 1798258669694,
          "createdAt": 1798258669694,
          "status": "queued",
          "streamId": "1798258669694-0",
          "replays": 0,
          "attempts": 0
        }
      ]
    },
    {
      "step": "crashed",
      "elapsedMs": 377,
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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "worker": "worker-a",
          "createdAt": 1798258669694,
          "replays": 0,
          "status": "running",
          "updatedAt": 1798258669901,
          "streamId": "1798258669694-0",
          "attempts": 1
        }
      ]
    },
    {
      "step": "duplicate",
      "elapsedMs": 381,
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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "worker": "worker-a",
          "createdAt": 1798258669694,
          "replays": 0,
          "status": "running",
          "updatedAt": 1798258669901,
          "streamId": "1798258669694-0",
          "attempts": 1
        }
      ]
    },
    {
      "step": "conflict",
      "elapsedMs": 384,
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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "worker": "worker-a",
          "createdAt": 1798258669694,
          "replays": 0,
          "status": "running",
          "updatedAt": 1798258669901,
          "streamId": "1798258669694-0",
          "attempts": 1
        }
      ]
    },
    {
      "step": "recovered",
      "elapsedMs": 1698,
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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258669694,
          "updatedAt": 1798258671353,
          "streamId": "1798258669694-0",
          "replays": 0,
          "attempts": 2
        }
      ]
    },
    {
      "step": "split",
      "elapsedMs": 2010,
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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258669694,
          "updatedAt": 1798258671353,
          "streamId": "1798258669694-0",
          "replays": 0,
          "attempts": 2
        },
        {
          "id": "94d311ab-c1ac-482f-b6c4-bae35d4d1c12",
          "dueAt": 1798258672561,
          "updatedAt": 1798258671661,
          "createdAt": 1798258671385,
          "streamId": "1798258671385-0",
          "status": "retrying",
          "replays": 0,
          "error": "http_429",
          "attempts": 1
        },
        {
          "id": "27e694df-3b79-4251-912b-9c327cf0ad30",
          "updatedAt": 1798258671661,
          "createdAt": 1798258671385,
          "streamId": "1798258671385-1",
          "status": "dead",
          "replays": 0,
          "error": "http_400",
          "attempts": 1
        }
      ]
    },
    {
      "step": "retried",
      "elapsedMs": 3094,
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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258669694,
          "updatedAt": 1798258671353,
          "streamId": "1798258669694-0",
          "replays": 0,
          "attempts": 2
        },
        {
          "id": "94d311ab-c1ac-482f-b6c4-bae35d4d1c12",
          "output": "Echo: retry: busy",
          "replays": 0,
          "createdAt": 1798258671385,
          "streamId": "1798258672604-0",
          "status": "succeeded",
          "updatedAt": 1798258672745,
          "attempts": 2
        },
        {
          "id": "27e694df-3b79-4251-912b-9c327cf0ad30",
          "updatedAt": 1798258671661,
          "createdAt": 1798258671385,
          "streamId": "1798258671385-1",
          "status": "dead",
          "replays": 0,
          "error": "http_400",
          "attempts": 1
        }
      ]
    },
    {
      "step": "replayed",
      "elapsedMs": 3400,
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
          "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
          "output": "Echo: Summarize the outage.",
          "status": "succeeded",
          "createdAt": 1798258669694,
          "updatedAt": 1798258671353,
          "streamId": "1798258669694-0",
          "replays": 0,
          "attempts": 2
        },
        {
          "id": "94d311ab-c1ac-482f-b6c4-bae35d4d1c12",
          "output": "Echo: retry: busy",
          "replays": 0,
          "createdAt": 1798258671385,
          "streamId": "1798258672604-0",
          "status": "succeeded",
          "updatedAt": 1798258672745,
          "attempts": 2
        },
        {
          "id": "27e694df-3b79-4251-912b-9c327cf0ad30",
          "output": "Echo: dead: bad input",
          "createdAt": 1798258671385,
          "streamId": "1798258672781-0",
          "status": "succeeded",
          "updatedAt": 1798258673053,
          "replays": 1,
          "attempts": 1
        }
      ]
    }
  ],
  "history": [
    {
      "id": "fef0c71a-89b3-4b7f-934b-c07d4f47d013",
      "events": [
        {
          "at": 1798258669694,
          "type": "submitted",
          "streamId": "1798258669694-0",
          "attempt": 0
        },
        {
          "at": 1798258669901,
          "type": "started",
          "attempt": 1,
          "streamId": "1798258669694-0",
          "worker": "worker-a"
        },
        {
          "at": 1798258671196,
          "type": "reclaimed",
          "attempt": 2,
          "streamId": "1798258669694-0",
          "worker": "worker-b"
        },
        {
          "at": 1798258671353,
          "type": "succeeded",
          "attempt": 2,
          "streamId": "1798258669694-0",
          "worker": "worker-b"
        }
      ]
    },
    {
      "id": "94d311ab-c1ac-482f-b6c4-bae35d4d1c12",
      "events": [
        {
          "at": 1798258671385,
          "type": "submitted",
          "streamId": "1798258671385-0",
          "attempt": 0
        },
        {
          "at": 1798258671521,
          "type": "started",
          "attempt": 1,
          "streamId": "1798258671385-0",
          "worker": "worker-b"
        },
        {
          "at": 1798258671661,
          "type": "retrying",
          "attempt": 1,
          "streamId": "1798258671385-0",
          "error": "http_429",
          "worker": "worker-b"
        },
        {
          "at": 1798258672604,
          "type": "dispatched",
          "attempt": 1,
          "streamId": "1798258672604-0"
        },
        {
          "at": 1798258672606,
          "type": "started",
          "attempt": 2,
          "streamId": "1798258672604-0",
          "worker": "worker-b"
        },
        {
          "at": 1798258672745,
          "type": "succeeded",
          "attempt": 2,
          "streamId": "1798258672604-0",
          "worker": "worker-b"
        }
      ]
    },
    {
      "id": "27e694df-3b79-4251-912b-9c327cf0ad30",
      "events": [
        {
          "at": 1798258671385,
          "type": "submitted",
          "streamId": "1798258671385-1",
          "attempt": 0
        },
        {
          "at": 1798258671521,
          "type": "started",
          "attempt": 1,
          "streamId": "1798258671385-1",
          "worker": "worker-b"
        },
        {
          "at": 1798258671661,
          "type": "dead",
          "attempt": 1,
          "streamId": "1798258671385-1",
          "error": "http_400",
          "worker": "worker-b"
        },
        {
          "at": 1798258672781,
          "type": "replayed",
          "attempt": 0,
          "streamId": "1798258672781-0"
        },
        {
          "at": 1798258672916,
          "type": "started",
          "attempt": 1,
          "streamId": "1798258672781-0",
          "worker": "worker-b"
        },
        {
          "at": 1798258673053,
          "type": "succeeded",
          "attempt": 1,
          "streamId": "1798258672781-0",
          "worker": "worker-b"
        }
      ]
    }
  ]
}
