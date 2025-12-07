(() => {
  const trace = window.QUEUE_TRACE
  const byId = id => document.getElementById(id)
  const labels = [
    ["Publish", "One prompt enters the queue", "The API binds the request key to a job ID and appends one stream entry. Both writes happen in the same Redis script.", "POST /jobs"],
    ["Crash", "Worker A exits early", `The mock model answered. Worker A exited with code ${trace.exit} before saving the result. Redis still lists the delivery as pending, and the job still reads “running”.`, "GET /jobs/{id}"],
    ["Repeat", "The client asks again", "The same key and prompt return the original job ID. The pending delivery stays in place. There is no second stream entry.", "POST /jobs"],
    ["Conflict", "The prompt changes", "The client reuses the key with a different prompt. The API rejects this request, leaving the original job untouched.", "POST /jobs"],
    ["Recover", "Worker B takes over", `After ${trace.visibilityMs} ms of idle time, XAUTOCLAIM transfers the delivery. Worker B calls the model again, saves the answer and acknowledges the entry in one script.`, "GET /jobs/{id}"],
    ["Split", "Two failures diverge", `A new batch produces HTTP 429 and 400 from the mock model. The first job waits ${trace.retryMs} ms for a retry. The second enters the dead-letter list.`, "POST /batches"],
    ["Retry", "The delayed job returns", "Worker B moves the due job back to the stream with a new entry ID. Its second attempt succeeds. The rejected job still needs a decision.", "GET /jobs/{id}"],
    ["Replay", "A manual replay succeeds", "The operator requeues the rejected job. The mock accepts it on the next call. Redis keeps the original job ID and the history of both attempts.", "POST /jobs/{id}/replay"]
  ]
  const previous = byId("prev")
  const next = byId("next")
  const play = byId("play")
  const steps = byId("steps")
  const jobs = byId("jobs")
  let index = 1
  let timer = null

  function text(id, value) { byId(id).textContent = value }
  function make(tag, value, className) {
    const element = document.createElement(tag)
    element.textContent = value ?? ""
    if (className) element.className = className
    return element
  }
  function pad(n) { return String(n).padStart(2, "0") }
  function drawMetric([label, value]) {
    const item = make("div")
    item.append(make("dt", label), make("dd", value, value ? "highlight" : ""))
    return item
  }

  function renderJobs(frame) {
    const opened = new Set([...jobs.querySelectorAll("details[open]")].map(item => item.dataset.job))
    const entries = frame.jobs.map((job, i) => {
      const row = make("details")
      row.dataset.job = job.id
      row.open = opened.has(job.id)
      const heading = make("summary")
      const title = make("span", "", "summary-text")
      title.append(
        make("strong", ["01   Outage summary", "02   Rate limit", "03   Rejected input"][i]),
        make("code", job.id.slice(0, 8)), make("em", job.status, job.status)
      )
      heading.append(title)
      row.append(heading)
      const record = trace.history.find(entry => entry.id === job.id)
      for (const e of record.events.filter(e => e.at <= job.updatedAt)) {
        const event = make("div", "", "event")
        event.append(make("span", "+" + (e.at - job.createdAt) + " ms"), make("span", e.type),
          make("span", e.error || e.worker || "—"), make("span", e.streamId))
        row.append(event)
      }
      return row
    })
    jobs.replaceChildren(...entries)
  }

  function draw() {
    const frame = trace.frames[index]
    const { queue, totals } = frame.health
    const [, heading, explanation, path] = labels[index]
    text("position", "Step " + pad(index + 1) + " of " + pad(labels.length))
    text("time", "+" + frame.elapsedMs + " ms")
    text("title", heading)
    text("explain", explanation)
    text("request", path + "  →  " + frame.http)
    byId("request").dataset.error = String(frame.http >= 400)

    const firstDead = index > 0
    const secondUsed = index >= 4
    text("state-a", firstDead ? "Exited" : "Offline")
    text("state-b", secondUsed ? "Active" : "Offline")
    text("calls", frame.calls + (frame.calls === 1 ? " call" : " calls"))
    text("stream-state", queue.pending ? queue.pending + " pending" : queue.ready + " ready")
    byId("stream").dataset.tone = "used"
    byId("first").dataset.tone = firstDead ? "lost" : "dim"
    byId("second").dataset.tone = secondUsed ? "used" : "dim"
    byId("mock").dataset.tone = frame.calls ? "used" : "dim"
    byId("path-a").classList.toggle("lost", firstDead && !secondUsed)
    byId("path-b").classList.toggle("used", secondUsed)

    Array.from(steps.children).forEach((button, i) => {
      button.classList.toggle("reached", i < index)
      if (i === index) button.setAttribute("aria-current", "step")
      else button.removeAttribute("aria-current")
    })
    previous.disabled = index === 0
    next.disabled = index === labels.length - 1
    text("play", timer ? "Pause" : next.disabled ? "Restart" : "Play")
    byId("metrics").replaceChildren(...[
      ["Ready", queue.ready], ["Pending", queue.pending], ["Delayed", queue.delayed],
      ["Dead letters", queue.dead], ["Succeeded", totals.succeeded], ["Model calls", frame.calls]
    ].map(drawMetric))
    renderJobs(frame)
    byId("readback").hidden = !next.disabled
    text("readback", `After both workers exited, a separate reader found ${trace.readback.jobs.length} matching results and ${trace.readback.pending} pending entries.`)
    text("raw", JSON.stringify(frame, null, 2))
  }

  function stop() { clearInterval(timer); timer = null }
  function seek(i) {
    stop()
    index = Math.max(0, Math.min(i, labels.length - 1))
    draw()
  }
  previous.addEventListener("click", () => seek(index - 1))
  next.addEventListener("click", () => seek(index + 1))
  play.addEventListener("click", () => {
    if (timer) stop()
    else {
      if (index === labels.length - 1) index = 0
      timer = setInterval(() => {
        index++
        if (index === labels.length - 1) stop()
        draw()
      }, 3800)
    }
    draw()
  })
  labels.forEach(([label], i) => {
    const button = make("button", label)
    button.type = "button"
    button.addEventListener("click", () => seek(i))
    steps.append(button)
  })
  document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault()
      seek(index + (event.key === "ArrowLeft" ? -1 : 1))
    }
  })
  text("version", "Redis " + trace.redis)
  draw()
})()
