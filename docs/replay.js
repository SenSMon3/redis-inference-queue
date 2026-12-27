(() => {
  const trace = window.QUEUE_TRACE
  const byId = id => document.getElementById(id)
  const english = [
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

const t = locale.text
  const translations = [
    ["投递", "一条请求进入队列", "API 把幂等键和任务 ID 绑定，同时向 Redis Stream 写入一条消息。两步在同一段 Lua 脚本中完成。"],
    ["崩溃", "A 收到了回答，却没来得及保存", "模型已经回答。进程 A 随后退出，退出码为 " + trace.exit + "。任务仍在运行中，Redis 里还留着一条未确认的消息。"],
    ["重复", "客户端再次提交", "幂等键和输入都没变，API 返回原任务 ID。队列里仍然只有原来那条消息。"],
    ["冲突", "同一个键，换了输入", "客户端沿用同一个幂等键，却改了提示词。API 返回 409，原任务保持不变。"],
    ["接管", "B 接手了未完成的任务", "消息空闲 " + trace.visibilityMs + " 毫秒后，B 用 XAUTOCLAIM 取得处理权，再次调用模型。保存结果和确认消息在同一段脚本中完成。"],
    ["分流", "两条新任务去了不同的地方", "模型分别返回 429 和 400。被限流的任务等待 " + trace.retryMs + " 毫秒再试，输入被拒绝的任务进入死信列表。"],
    ["重试", "限流任务自动重试", "等待结束后，B 用新的消息 ID 把任务放回队列，第二次调用成功。死信列表里的任务仍需人工处理。"],
    ["重放", "人工重放成功", "操作员把被拒绝的任务重新入队，这次模拟服务接受了它。Redis 保留原任务 ID 和两次尝试的记录。"]
  ]
  const statusNames = {queued:"排队中",running:"处理中",succeeded:"已完成",retrying:"待重试",dead:"死信"}
  const metrics = {Ready:"待处理",Pending:"待确认",Delayed:"延迟重试","Dead letters":"死信",Succeeded:"已完成","Model calls":"模型调用"}
  const wheels = Array.from({length:13}, (_, i) => {
    const wheel = document.createElementNS("http://www.w3.org/2000/svg","use")
    wheel.setAttribute("href","#gear")
    byId("wheels").append(wheel)
    return [wheel, 46 + i * 33]
  })
  const show = (id, on) => { byId(id).style.visibility = on ? "visible" : "hidden" }
  function conveyor(p, index) {
    const frame = trace.frames[index]
    const split = index >= 5
    const recovered = index === 4
    const waiting = index >= 1 && index <= 3
    const at = (a,b) => Math.max(0,Math.min(1,(p-a)/(b-a)))
    const place = (id,x,y,r=0) => byId(id).setAttribute("transform","translate("+x+" "+y+") rotate("+r+")")
    const jam = index === 1 ? p >= .36 : index > 1
    const arrive = at(.04,.36)
    const smooth=x=>x*x*(3-2*x)
    const carried = smooth(at(.26,.61))
    const lift = 15*(smooth(at(.21,.31))-smooth(at(.51,.61)))
    const aDown = index === 1 ? 7 * (at(.18,.32)-at(.36,.45)) : 0
    const bDown = recovered ? 8*(at(.12,.21)-at(.61,.68))-lift : 0
    const bx = recovered ? 311-106*smooth(at(0,.16))+127*carried-21*smooth(at(.64,.78)) : 311
    const retreat = recovered ? smooth(at(0,.12)) : 0
    const ax = 165-42*retreat
    place("craneA",ax,48+aDown,jam?-11:0)
    byId("cordA").setAttribute("d","M"+ax+" 24v21")
    byId("bang").setAttribute("transform","translate("+(205-42*retreat)+" 42) scale("+(1-.45*retreat)+")")
    place("craneB",bx,48+bDown)
    byId("cordB").setAttribute("d","M"+bx+" 24v"+(21+bDown))
    place("store",54,63 - (index<4 ? 4*Math.sin(Math.PI*at(0,.25)):0))
    show("echo",waiting && index>1 && p<.62)
    place("echo",94+44*at(.04,.33)-46*at(.38,.63),115)
    byId("echo").style.opacity=.72*(1-at(.45,.62))
    show("link",recovered && p>=.1 && p<.65)
    place("link",225+110*at(.1,.65),81)
    show("sparks", (recovered || index>=6) && p>.81 && p<.95)
    place("sparks",0,-5*at(.81,.96))
    byId("craneA").style.color=jam?"#f17b54":"#fec080"
    byId("craneB").style.color=index<4?"#ceded4":"#84ddae"
    show("bang",jam&&!split)
    show("denied",frame.http===409 && p>=.25)
    show("delayed",index===5 || index===6 && p<.34)
    show("dead",index===5 || index===6 || index===7 && p<.34)
    show("success",index>=4 && (index===5 || p>=.83))
    show("box", index<5 || index>=6 && p>=.34 && p<.83)
    if(index===0) place("box",91+20*arrive,115)
    if(index===1) place("box",92+74*arrive+39*at(.36,.56),115-10*Math.sin(Math.PI*at(.34,.57)),jam?8*(1-at(.56,.65)):0)
    if(index===2 || index===3) place("box",205,115)
    if(recovered){
      place("box",205+127*carried+74*smooth(at(.61,.83)),115-lift)
      show("box",p<.83)
    }
    if (split) {
      place("dead",index===5?201+38*at(0,.4):239,115)
      place("delayed",index===5?283+37*at(.08,.49):320,115)
      place("box", (index===6?320:239) + (index===6?71:152)*at(.34,.78),115)
    }
    const rolling = index===0 ? arrive : index===1 ? at(0,.56) : waiting ? 0 : split ? at(0,.78) : at(.61,.83)
    for(const [wheel,x] of wheels) placeNode(wheel,x,rolling*430)
    function placeNode(node,x,deg) { node.setAttribute("transform","translate("+x+" 131) rotate("+deg+")") }
    const label=index<5?"01":index===6?"02":"03"
    if(byId("jobLabel").textContent!==label)text("jobLabel",label)
    const captions = [
      t("One new job","新任务入队"),
      jam?t("A crashed. Job pending.","A 退出，任务待确认"):t("A calls the model","A 调用模型"),
      t("Same ID, one job","同一 ID，仍是一条任务"),
      t("Conflict · HTTP 409","输入冲突 · 409"),
      p<.83?t("B takes the job","B 接手任务"):t("Two calls, one result","调用两次，保存一次"),
      t("429 waits · 400 stops","429 等待，400 转死信"),
      t("Job 02 retries","02 自动重试"),
      t("Job 03 replays","03 人工重放")
    ]
    if(byId("cue").textContent!==captions[index])text("cue",captions[index])
  }
  const belt = illustration(byId("motion"), p => conveyor(p, index), 3650)
  byId("how").onclick=()=>{ byId("instructions").open=true }
  const moments = [
    ["One prompt enters Redis.", "一条请求进入 Redis。"],
    ["Worker A crashed. Now what?", "A 退出了，谁来接手？"],
    ["Same request, same job.", "重复提交，还是原来的任务。"],
    ["New prompt, old key.", "换了提示词，没换键。"],
    ["Two calls. One saved answer.", "调用两次，只存一份。"],
    ["Retry one. Park the other.", "一个等重试，一个进死信。"],
    ["Job 02 is back.", "02 号任务自动重试。"],
    ["Job 03 gets another try.", "人工重放 03 号任务。"]
  ]
  let shown = -1
  function illustrate() {
    const step = index === 0 ? 1 : index < 4 ? 4 : index === 7 ? 0 : index + 1
    const nextAction = [
      ["Publish again","回到开头"], ["Crash A","让 A 退出"], null, null, ["Recover with B","让 B 接手"],
      ["Split jobs","查看分流"], ["Retry 02","重试 02"], ["Replay 03","重放 03"]
    ]
    text("moment",t(...moments[index]))
    text("jump",t(...nextAction[step]))
    byId("jump").onclick = () => seek(step)
    if (index !== shown) {
      shown = index
      belt.start()
    }
  }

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
    item.append(make("dt", t(label, metrics[label])), make("dd", value, value ? "highlight" : ""))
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
        make("strong", t(["01   Outage summary", "02   Rate limit", "03   Rejected input"][i],["01   故障摘要","02   请求限流","03   输入被拒"][i])),
        make("code", job.id.slice(0, 8)), make("em", t(job.status,statusNames[job.status] || job.status), job.status)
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
    const labels = locale.zh ? translations : english
    const [, heading, explanation] = labels[index]
    const path = english[index][3]
    illustrate()
    text("position", t("Step " + pad(index + 1) + " of " + pad(english.length), "第 " + (index+1) + " / " + english.length + " 步"))
    text("time", "+" + frame.elapsedMs + " ms")
    text("title", heading)
    text("explain", explanation)
    text("request", path + "  →  " + frame.http)
    byId("request").dataset.error = String(frame.http >= 400)

    const firstDead = index > 0
    const secondUsed = index >= 4
    text("state-a", firstDead ? t("Exited","已退出") : t("Offline","离线"))
    text("state-b", secondUsed ? t("Active","运行中") : t("Offline","离线"))
    text("calls", frame.calls + t(frame.calls === 1 ? " call" : " calls"," 次调用"))
    text("stream-state", queue.pending ? queue.pending + t(" pending"," 待确认") : queue.ready + t(" ready"," 待处理"))
    byId("stream").dataset.tone = "used"
    byId("first").dataset.tone = firstDead ? "lost" : "dim"
    byId("second").dataset.tone = secondUsed ? "used" : "dim"
    byId("mock").dataset.tone = frame.calls ? "used" : "dim"
    byId("path-a").classList.toggle("lost", firstDead && !secondUsed)
    byId("path-b").classList.toggle("used", secondUsed)

    Array.from(steps.children).forEach((button, i) => {
      button.textContent = labels[i][0]
      button.classList.toggle("reached", i < index)
      if (i === index) button.setAttribute("aria-current", "step")
      else button.removeAttribute("aria-current")
    })
    previous.disabled = index === 0
    next.disabled = index === english.length - 1
    text("play", timer ? t("Pause all","暂停流程") : next.disabled ? t("Replay all","重播全部") : t("Play steps","播放流程"))
    byId("metrics").replaceChildren(...[
      ["Ready", queue.ready], ["Pending", queue.pending], ["Delayed", queue.delayed],
      ["Dead letters", queue.dead], ["Succeeded", totals.succeeded], ["Model calls", frame.calls]
    ].map(drawMetric))
    renderJobs(frame)
    byId("readback").hidden = !next.disabled
    text("readback", t(`After both workers exited, a separate reader found ${trace.readback.jobs.length} matching results and ${trace.readback.pending} pending entries.`, `两个工作进程退出后，独立读取程序查到 ` + trace.readback.jobs.length + " 条相符的结果、" + trace.readback.pending + " 条待确认消息。"))
    text("raw", JSON.stringify(frame, null, 2))
  }

  function stop() { clearInterval(timer); timer = null }
  function seek(i) {
    stop()
    index = Math.max(0, Math.min(i, english.length - 1))
    draw()
  }
  previous.addEventListener("click", () => seek(index - 1))
  next.addEventListener("click", () => seek(index + 1))
  play.addEventListener("click", () => {
    if (timer) stop()
    else {
      if (index === english.length - 1) index = 0
      timer = setInterval(() => {
        index++
        if (index === english.length - 1) stop()
        draw()
      }, 3800)
    }
    draw()
  })
  english.forEach(([label], i) => {
    const button = make("button", label)
    button.type = "button"
    button.addEventListener("click", () => seek(i))
    steps.append(button)
  })
  document.addEventListener("keydown", event => {
    if (document.body.dataset.view !== "trace" || event.defaultPrevented) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault()
      seek(index + (event.key === "ArrowLeft" ? -1 : 1))
    }
  })
  text("version", "Redis " + trace.redis)
  startLab()

  function startLab() {
    const root = document.body
    const media = matchMedia("(prefers-reduced-motion: reduce)")
    const controls = byId("action")
    const watch = byId("watch")
    const states = ["working", "crashed", "claimed", "rejected", "saved"]
    const params = new URLSearchParams(location.search)
    const ready = trace.frames[1]
    const done = trace.frames[4]
    const delay = (trace.visibilityMs / 1000).toLocaleString("en-US") + " s"
    let state = 0, auto = false, animation = 0, advanceTimer = 0
    let progress = 0, started = 0, refused = false
    const durations = [880,630,850,520,1100]

    const scenes = [
      [
        ["A has the answer", "A 收到了模型的回答"],
        ["Cut the power before A saves it.", "趁 A 还没保存，切断它的电源。"],
        ["Cut power to A", "让 A 断电"],
        "M13 2 4 14h7l-1 8 10-13h-8z"
      ], [
        ["The job is still pending", "任务还在等确认"],
        ["After " + delay + " of inactivity, B can claim it.", "消息空闲 " + trace.visibilityMs / 1000 + " 秒后，B 可以接手。"],
        ["Claim with B", "让 B 接手"],
        "M4 12h16m-7-7 7 7-7 7"
      ], [
        ["B owns the job now", "B 已接手这条任务"],
        ["Try submitting A’s first answer with its old lease.", "假如 A 只是卡住了，现在还能提交原来的回答吗？"],
        ["Try A’s answer", "试着提交 A 的回答"],
        "M9 4H4v5m0-5 7 7m3-6a8 8 0 1 1-9 10"
      ], [
        ["A’s write was rejected", "A 的写入被拒绝"],
        ["The owner changed. Redis still needs B’s answer.", "任务已经转给 B，旧凭据不能写入结果。"],
        ["Save B’s answer", "保存 B 的回答"],
        "m4 12 5 5L20 6"
      ], [
        ["Only B’s answer was saved", "只有 B 的回答写入了 Redis"],
        ["B called the model again and acknowledged the job.", "B 重新请求模型，保存新回答并确认消息。"],
        ["Start over", "再试一次"],
        "M3 11a9 9 0 1 1 2 7M3 4v7h7"
      ]
    ]

    function watchLabel() {
      const value = auto ? t("Pause", "暂停") : state === 0 || state === 4 ? t("Watch", "看演示") : t("Continue", "继续播放")
      text("watchLabel", value)
      watch.setAttribute("aria-pressed", String(auto))
      byId("watchIcon").setAttribute("d", auto ? "M7 5v14M17 5v14" : "m6 4 13 8-13 8z")
      root.dataset.playing = String(auto)
    }

    function update() {
      const [title, note, action, icon] = scenes[state]
      text("moment", t("Whose answer gets saved?", "谁能写回结果？"))
      text("turn", t(...title))
      text("why", t(...note))
      text("actionLabel", t(...action))
      byId("actionIcon").setAttribute("d", icon)
      byId("saveDirect").hidden = state !== 2
      root.dataset.state = states[state]
      text("jobRef", ready.jobs[0].id.slice(0,8))
      text("owner", ["A",t("A · off","A · 离线"),"B","B","—"][state])
      text("pending", state < 4 ? ready.health.queue.pending : done.health.queue.pending)
      text("callCount", state < 4 ? ready.calls : done.calls)
      text("saved", state < 4 ? "0" : "1 · B")
      watchLabel()
    }

    function paint(fraction) {
      const ease = x => x*x*(3-2*x)
      const k = ease(fraction)
      const phase = [.35*k, .35+.65*k, .25*k, .25, .25+.75*k][state]
      conveyor(phase, state < 2 ? 1 : 4)
      show("expired", state === 3 || (state === 4 && refused))
      show("written", state === 4 && fraction > .8)
      if (state >= 3 && refused) {
        const kick = state === 3 ? Math.sin(Math.PI*fraction) : 0
        byId("expired").setAttribute("transform","translate("+(120+43*kick)+" "+(96-12*kick)+") rotate(-7)")
      }
      if (state >= 2) {
        show("bang", false)
        byId("craneA").style.color = "#c1cdc5"
      }
    }

    function animate(now) {
      progress = media.matches ? 1 : Math.max(0,Math.min(1,(now-started)/durations[state]))
      paint(progress)
      if (progress < 1) animation = requestAnimationFrame(animate)
    }

    function plan() {
      clearTimeout(advanceTimer)
      if (!auto || document.hidden) return
      advanceTimer = setTimeout(() => go(state + 1, true), [1850,1950,2300,2100][state])
    }

    function go(next, playing = false) {
      cancelAnimationFrame(animation)
      state = next % scenes.length
      auto = playing && state !== 4
      if (!state) refused = false
      if (state === 3) refused = true
      update()
      started = performance.now()
      animate(started)
      plan()
    }

    function view(lab) {
      const switched = root.dataset.view !== (lab ? "lab" : "trace")
      if (switched) {
        stop()
        auto = false
        clearTimeout(advanceTimer)
        cancelAnimationFrame(animation)
      }
      root.dataset.view = lab ? "lab" : "trace"
      byId("labTab").setAttribute("aria-pressed",String(lab))
      byId("traceTab").setAttribute("aria-pressed",String(!lab))
      for (const id of ["ledger","labNote","labCaption"]) byId(id).hidden = !lab
      for (const id of ["player","history","traceCaption"]) byId(id).hidden = lab
      text("eyebrow", lab ? t("Handoff lab","接管实验") : t("Recorded experiment","实验回放"))
      belt.enable(!lab)
      if (lab) {
        update()
        if (switched) { progress = 1; paint(progress) }
      } else {
        show("expired", false)
        show("written", false)
        draw()
      }
    }
    controls.onclick = () => go(state + 1)
    byId("saveDirect").onclick = () => { go(4); controls.focus({preventScroll:true}) }
    byId("craneA").onclick = () => {
      if (root.dataset.view === "lab" && (state === 0 || state === 2)) go(state + 1)
    }
    byId("craneB").onclick = () => {
      if (root.dataset.view === "lab" && state > 0 && state < 4) go(state === 1 ? 2 : 4)
    }
    watch.onclick = () => {
      if (state === 4) return go(0, true)
      auto = !auto
      cancelAnimationFrame(animation)
      if (auto && progress < 1) {
        started = performance.now() - progress * durations[state]
        animation = requestAnimationFrame(animate)
      }
      watchLabel()
      plan()
    }
    byId("labTab").onclick = () => view(true)
    byId("traceTab").onclick = () => view(false)
    document.addEventListener("languagechange", () => view(root.dataset.view === "lab"))
    document.addEventListener("visibilitychange", plan)
    media.addEventListener("change", () => {
      if (!media.matches || root.dataset.view !== "lab") return
      auto = false
      cancelAnimationFrame(animation)
      paint(1)
      watchLabel()
      plan()
    })
    view(true)
    go(0, params.get("play") === "1")
  }
})()
