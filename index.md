---
layout: default
title: Home
---

<div class="hero">
  <img src="/assets/img/profile.jpg" alt="Portrait of Adarsh Kumar" width="350" height="350">
  <div class="intro">
    <h1>Adarsh Kumar, PhD</h1>
    <p class="tagline">Computational &amp; cognitive neuroscientist studying how humans predict, learn, and control movement.</p>
    <p>I am a Postdoctoral Fellow in the <a href="https://limb.queensu.ca/">LIMB Lab</a> at Queen's University (supervisor: Stephen H. Scott). My research asks how the nervous system integrates prior experience, context, bodily state, and uncertain sensory evidence to predict, learn, and control behaviour, using human behavioural experiments, computational modelling, EMG, psychophysics, and neural recordings.</p>
    <p class="contact-line">I am always glad to hear from students and colleagues who share these questions. Write to me at <a href="mailto:adarsh.kumar@queensu.ca">adarsh.kumar@queensu.ca</a>.</p>
  </div>
</div>

## Selected work

<div class="selected">
<div class="sel-item">
<p class="sel-q">What part of a skill learned with one arm can the other arm use?</p>
<p>The slow, implicit component of learning predicts how much transfers to the other arm, and disrupting left posterior parietal cortex after learning blocks that transfer.</p>
<p class="sel-links"><em>PNAS</em>, 2020 · <a href="https://doi.org/10.1073/pnas.2001179117">paper</a> · <a href="/blog/2026/two-arms-one-memory/">in plain words</a></p>
</div>
<div class="sel-item">
<p class="sel-q">Do errors about the limb and errors about the task teach the brain the same thing?</p>
<p>No. Sensory prediction errors and task performance errors drive sensorimotor learning through separate mechanisms.</p>
<p class="sel-links"><em>PLOS Biology</em>, 2024 · <a href="https://doi.org/10.1371/journal.pbio.3002703">paper</a> · <a href="/blog/2026/two-kinds-of-error/">in plain words</a></p>
</div>
<div class="sel-item">
<p class="sel-q">When two motor memories compete, how does the brain choose which one to use?</p>
<p>It weighs contextual cues against the learned statistics of how often the world switches between contexts, so memory expression is an inference about the current context.</p>
<p class="sel-links"><em>iScience</em>, 2026 · <a href="https://doi.org/10.1016/j.isci.2026.116281">paper</a> · <a href="/blog/2026/why-your-brain-keeps-competing-memories/">in plain words</a></p>
</div>
</div>

## News

<ul class="news-list">
  <li><span class="news-date">Dec 2026</span><span>Started <a href="/blog/#natures-athletes"><em>Nature's Athletes</em></a>, a blog series on the movement skills of animals, and added new posts to <a href="/blog/#mind-in-motion"><em>Mind in Motion</em></a>. A new <a href="/play/">Games</a> page has five short games about how the brain moves the body, including <a href="/play/living-arm/">The living arm</a>.</span></li>
  <li><span class="news-date">Nov 2026</span><span>Gave a talk in the Centre for Neuroscience Studies Seminar Series at Queen's University.</span></li>
  <li><span class="news-date">Jul 2026</span><span>Paper published in <em>iScience</em>: contextual cues and transition statistics drive expression of competing motor memories.</span></li>
  <li><span class="news-date">Jun 2026</span><span>Started <a href="/blog/#mind-in-motion"><em>Mind in Motion</em></a>, a public-facing series on the neuroscience of movement, written to be readable by anyone but with depth for specialists.</span></li>
  <li><span class="news-date">Jun 2026</span><span>Released six open-source toolboxes spanning behaviour, modelling, EMG, kinematics, neural decoding, and recurrent-network dynamics. See <a href="/projects/">Projects</a>.</span></li>
  <li><span class="news-date">2026</span><span>Awarded a Diversity Fellowship at Neural Control of Movement (NCM), Kobe, Japan, and presented two posters at the meeting.</span></li>
  <li><span class="news-date">Oct 2025</span><span>Paper published in <em>Journal of Neurophysiology</em>: interaction between model-based and model-free mechanisms in motor learning.</span></li>
  <li><span class="news-date">Jul 2024</span><span>Paper published in <em>PLOS Biology</em>: limb-related and task-related errors drive sensorimotor learning through separate mechanisms.</span></li>
</ul>

## In brief

- **PhD, Mechanical Engineering**, IIT Gandhinagar (2021), mechanisms and neural substrates of effector-independent motor memories
- **7 peer-reviewed papers** including *PNAS*, *PLOS Biology*, and *Journal of Neurophysiology*; 3 preprints under review
- **Methods:** state-space, Bayesian, and neural-network modelling · KINARM robotics · multichannel EMG and motor units · NHP neurophysiology · psychophysics · TMS/tDCS
- **Open-source code:** six tested toolboxes spanning behaviour, modelling, EMG, kinematics, neural decoding, and RNN dynamics, see <a href="/projects/">Projects</a> and <a href="https://github.com/BabaAdarsh">GitHub</a>
- Reviewer for *Journal of Neurophysiology*, *Journal of Neuroscience*, *Cerebral Cortex*, *PLOS Biology*, *eNeuro*, and others

<div class="leap-bg" aria-hidden="true"><canvas id="leap-canvas"></canvas></div>
<div class="leap-bg arm-bg" aria-hidden="true"><canvas id="arm-canvas"></canvas></div>
<aside class="leap-ro" id="leap-ro" aria-label="The leaping monkey in the background">
  <p class="leap-title">Beside this page, a monkey sizes up each gap with a few noisy looks, weighs them against past gaps, picks an aim, and learns from where it lands.</p>
  <p class="leap-head"><b data-k="n">Leap 1</b> <span data-k="note">Walking to the branch tip.</span></p>
  <p class="leap-hint">Move your pointer near the monkey, or click a branch ahead of it to leave a fig.</p>
  <div class="leap-more" id="leap-more">
  <dl>
    <dt>Prior</dt><dd data-k="prior">from past gaps</dd>
    <dt>Looks</dt><dd data-k="looks">not yet</dd>
    <dt>Belief</dt><dd data-k="belief">not yet</dd>
    <dt>Aim</dt><dd data-k="aim">not yet</dd>
    <dt>Take-off</dt><dd data-k="v">not yet</dd>
    <dt>Branch give</dt><dd data-k="give">not yet</dd>
    <dt>P(catch)</dt><dd data-k="p">not yet</dd>
    <dt>Outcome</dt><dd data-k="out">waiting</dd>
    <dt>Push memory</dt><dd data-k="mem">dry 1.00, wet untried</dd>
  </dl>
  <canvas class="leap-chart" aria-hidden="true"></canvas>
  <canvas class="leap-spark" aria-hidden="true"></canvas>
  <p class="leap-cap">Top: how it chose its aim. Bottom: landing error at the branch tip, last 24 leaps. Grey band: catchable. Shaded: rain. Amber: one handed catch.</p>
  </div>
  <button type="button" id="leap-more-btn" aria-controls="leap-more" aria-expanded="false">How it decides</button>
  <button type="button" id="leap-pause">Pause</button>
</aside>
<script src="/assets/js/monkey-leap.js?v=8" defer></script>
<script src="/assets/js/robot-arm.js?v=2" defer></script>
<script src="/assets/js/leap-home.js?v=9" defer></script>
