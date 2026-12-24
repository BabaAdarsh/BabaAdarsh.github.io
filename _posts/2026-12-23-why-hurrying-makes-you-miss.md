---
layout: post
date: 2026-12-23 10:00:00 -0500
title: "Why hurrying makes you miss: speed, accuracy and the noise in our muscles"
tags: [speed-accuracy trade-off, Fitts's law, motor noise, motor units, mind in motion]
---

<div class="series-note">
<b>Mind in Motion</b>, post thirteen. The last post asked how the brain decides how fast to move. This one asks what that speed costs. Moving faster almost always means moving less accurately, and the reason turns out to lie in the muscles themselves.
</div>

You are late, your phone is buzzing, and you try to type a quick reply while walking to the bus. The message comes out full of typos. Later, sitting down with a cup of tea, you type the same kind of message without a single mistake. Nothing about your fingers changed in between. What changed was speed.

The same thing happens when you thread a needle, park a car, sign your name in a hurry, or throw a dart. Go fast and you miss more often. Slow down and you hit. Everyone knows this. It is so familiar that it seems hardly worth asking why. But the trade-off between speed and accuracy is one of the most reliable laws in all of behaviour, and explaining it has taught us something important about how the nervous system controls movement.

## A law of movement

The first careful study was done more than a century ago. In 1899, Robert Woodworth asked people to draw lines of a set length, back and forth, in time with a metronome (Woodworth, 1899). As the metronome sped up, the lines became less accurate. Woodworth also noticed that each movement seemed to have two parts: a fast initial burst that carried the pen most of the way, and a slower phase near the end in which the movement was adjusted to land on target. When people drew with their eyes closed, accuracy was poor at every speed. With their eyes open, accuracy improved a great deal, but only when the movements were slow enough to leave time for that final adjustment.

Half a century later, Paul Fitts turned this into a law (Fitts, 1954). He asked people to tap back and forth between two targets as quickly as they could. He varied two things: how far apart the targets were, and how wide they were. The time each movement took rose in a very regular way. Doubling the distance added a fixed amount of time. Halving the width of the target added the same fixed amount. What mattered was the ratio of distance to width, and the time grew with the logarithm of that ratio. This relationship, now called Fitts's law, has held up in thousands of studies, for hands, feet and heads, in children and older adults, and even for moving a computer mouse. Designers of buttons and menus use it to this day.

<div class="deeper">
<span class="deeper-label">Going deeper</span>
<p>In its common form, Fitts's law states that movement time MT = a + b log<sub>2</sub>(2D/W), where D is the distance to the target, W is its width, and a and b are constants fitted for each person and task. The logarithmic term is often called the index of difficulty, measured in bits, because Fitts framed the motor system as a channel with a limited capacity for information. That framing was influential but is not the only way to derive the law. Meyer and colleagues showed that a similar relationship emerges if a movement is made of a main submovement followed, when needed, by corrective submovements, and the durations of these are chosen to minimise the total time given the noise in each one (Meyer et al., 1988).</p>
</div>

## The noise gets louder as you push harder

Why should fast movements be less accurate? One natural answer is that a fast movement leaves less time to use vision to correct it. That is part of the story, and it is what Woodworth saw. But fast movements are less accurate even when there is no time to correct them at all, and even with the eyes closed. Something about the act of moving quickly makes the movement itself more variable.

A key idea came from Richard Schmidt and colleagues, who studied very fast aiming movements (Schmidt et al., 1979). They showed that the variability of where a movement ends grows with the size of the forces used to produce it. A fast movement needs large forces to accelerate and then stop the limb. If the noise in those forces grows with their size, fast movements will be more variable, simply because they use bigger forces.

In 1998, Christopher Harris and Daniel Wolpert made this idea precise and showed how far it reaches (Harris and Wolpert, 1998). They proposed that the noise in motor commands is signal-dependent: the larger the command, the larger the noise, roughly in proportion. If that is true, then the brain faces a choice every time it moves. It can use large commands and arrive quickly but less accurately, or small commands and arrive slowly but more accurately. Harris and Wolpert showed that if the brain plans each movement to minimise the spread of where it ends up, given a fixed time to get there, the model reproduces Fitts's law. It also predicts the smooth, bell-shaped speed profile of everyday reaches and the time course of rapid eye movements. A single assumption about noise explained a whole family of findings.

## Where the noise comes from

That leaves a question that is close to my own work: why should the noise grow with the size of the command? The answer seems to lie in how muscles produce force.

A muscle is controlled through motor units. Each motor unit is a single neuron in the spinal cord together with the muscle fibres it drives. To make a small force, the nervous system recruits a few small motor units. To make a larger force, it recruits more units, and progressively larger ones, and makes all of them fire faster. This orderly recruitment, from small to large, is one of the most reliable rules in neurophysiology.

Kelvin Jones, Antonia Hamilton and Daniel Wolpert used a computer model of a pool of motor units to ask whether this recruitment scheme could, on its own, produce noise that grows with force (Jones et al., 2002). It could. Each motor unit produces a small twitch of force each time it fires, and the timing of those firings is slightly irregular. Large motor units, recruited only for strong contractions, produce large twitches, so their irregularities add a lot of variability to the total force. In the model, this was enough to make the force fluctuations grow roughly in proportion to the mean force, as measured in people. The noise in your muscles, in other words, is not a defect added on top. It comes from the very design that lets one muscle produce both tiny and large forces.

<div class="deeper">
<span class="deeper-label">Going deeper</span>
<p>In Jones and colleagues' model, the number and size distribution of motor units, their recruitment thresholds and the variability of their firing all shaped the noise, and the proportional relationship between force and its variability emerged most clearly from the orderly recruitment of units of increasing size. Recording the firing of individual motor units in people, with fine-wire electrodes inserted into the muscle or with dense arrays of surface electrodes, is how these ideas can be tested directly. It is also why motor unit recordings are useful for asking how strategies such as bracing, which raise the activity of opposing muscles at the same time, change the variability of force and the precision of movement.</p>
</div>

## A brain that plans for its own noise

If noise is unavoidable, then a sensible nervous system should plan around it. This is the deeper lesson of the speed and accuracy trade-off. Your brain does not simply send a command and hope. It chooses how fast to move, and how to shape the movement, with its own noise taken into account.

This connects to ideas described elsewhere in this series. In the post on <a href="/blog/2026/catching-a-moving-target/">the smart reflex</a>, I described optimal feedback control, the idea that the brain corrects only the errors that matter for the task (Todorov and Jordan, 2002). Signal-dependent noise is one of the main reasons that idea is needed: because every command carries noise, the brain must keep watching and correcting as the movement unfolds, and it should save its corrections for the parts of the movement that threaten the goal. A wide target allows the movement to wander. A narrow target does not, and so the brain slows down to keep the noise in check.

And in the last post, on <a href="/blog/2026/the-price-of-moving/">the price of moving</a>, I described how the brain sets the vigour of a movement by weighing its reward against its effort (Shadmehr et al., 2016). Accuracy is part of that same calculation. Moving faster gets you to the reward sooner, but it costs more effort and it raises the chance of missing. The speed you choose, on the way to the bus or sitting with your tea, reflects all three.

## What this means

The next time you make a typo in a hurry, it is worth remembering that you are seeing a deep property of the motor system. Your muscles are noisy in a particular way, the noise grows as you push harder, and your brain normally manages this so well that you only notice when time pressure forces it to accept more risk.

This has practical consequences too. Changes in the speed and accuracy trade-off are a sensitive marker of how the motor system is working, which is one reason why robotic tasks that measure the speed, accuracy and variability of simple reaches are used to assess people after a stroke. A simple tap from one target to another, timed and measured, says a surprising amount about the brain that produced it.

<div class="series-note">
A new post in <b>Mind in Motion</b> goes up about once a month. Subscribe via <a href="/feed.xml">RSS</a> so you do not miss the next one.
</div>

## References

<div class="refs" markdown="1">
1. Woodworth, R. S. (1899). The accuracy of voluntary movement. *Psychological Review Monograph Supplements*, 3(3), i-114.
2. Fitts, P. M. (1954). The information capacity of the human motor system in controlling the amplitude of movement. *Journal of Experimental Psychology*, 47(6), 381-391.
3. Meyer, D. E., Abrams, R. A., Kornblum, S., Wright, C. E., and Smith, J. E. K. (1988). Optimality in human motor performance: ideal control of rapid aimed movements. *Psychological Review*, 95(3), 340-370.
4. Schmidt, R. A., Zelaznik, H., Hawkins, B., Frank, J. S., and Quinn, J. T. (1979). Motor-output variability: a theory for the accuracy of rapid motor acts. *Psychological Review*, 86(5), 415-451.
5. Harris, C. M., and Wolpert, D. M. (1998). Signal-dependent noise determines motor planning. *Nature*, 394(6695), 780-784.
6. Jones, K. E., Hamilton, A. F. de C., and Wolpert, D. M. (2002). Sources of signal-dependent noise during isometric force production. *Journal of Neurophysiology*, 88(3), 1533-1544.
7. Todorov, E., and Jordan, M. I. (2002). Optimal feedback control as a theory of motor coordination. *Nature Neuroscience*, 5(11), 1226-1235.
8. Shadmehr, R., Huang, H. J., and Ahmed, A. A. (2016). A representation of effort in decision-making and motor control. *Current Biology*, 26(14), 1929-1934.
</div>
