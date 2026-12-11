---
layout: post
title: "Why your brain keeps competing memories for the same movement"
tags: [motor learning, memory, computational neuroscience]
---

A tennis player switches between a flat serve and a kick serve. A driver moves between a manual and an automatic car. A patient relearns to walk after a stroke while their old gait pattern lingers. In each case, the brain holds *multiple* memories for what is nominally the same action, and somehow has to decide, moment to moment, which one to use.

This is the question that has occupied much of my research: not just how we learn movements, but how the brain manages a *library* of learned behaviours that can compete with each other.

## Learning isn't the hard part, retrieval is

In the lab, we study this with a deceptively simple task. People reach to targets on a screen while we quietly twist the picture of where their hand is. Reach straight, and the cursor veers 30° off to one side. Within a few dozen tries, people compensate without being told how: their brain has learned a new mapping between hand and screen.

Now twist it the other way. People adapt again. But here's the interesting part: the two memories don't simply overwrite each other. Under the right conditions, both survive, and behaviour at any moment reflects a competition between them. Performance failures often aren't failures of *learning* at all, they're failures of *expression*: the wrong memory, or the wrong mixture of memories, got retrieved.

## Context is the key the brain uses

How does the brain decide which memory to express? Our recent work, published in *iScience* in 2026, points to two ingredients.

The first is **contextual cues**, sensory signals that label which environment you're in, like the feel of a clutch pedal under your foot. The second is subtler: the brain also keeps track of **how often the world tends to switch** between situations, and uses that history to guess which one it is in now. Retrieval, in other words, is an inference problem: the brain weighs what it senses right now against what past experience says is likely.

<div class="deeper">
<span class="deeper-label">Going deeper</span>
<p>Across six visuomotor adaptation experiments, participants learned opposing rotations linked to distinct cues, under blocked or interleaved schedules, and were tested in stable or dynamic environments (Kumar et al., 2026). The second ingredient is <b>transition statistics</b>: the brain tracks how often the world switches between contexts and uses that history as a prior. After imbalanced training, memory expression is biased toward the more stable context; when stabilities are matched, it tilts toward the more recent one. When training and testing statistics mismatch, cue-based retrieval fails. High-entropy, interleaved training lets the cues do their job across testing conditions.</p>
</div>

This single principle turns out to explain several phenomena that have puzzled the field for decades, interference between memories, the spontaneous recovery of "lost" memories, and why variable practice produces more robust learning.

## Why this matters beyond the lab

If poor performance can reflect wrong-memory expression rather than absent learning, that changes how we should think about rehabilitation. A stroke patient who struggles may not need more repetitions of the right behaviour, they may need training that helps the nervous system *infer the right context* for it. And for machine learning, biological context-inference offers a blueprint for one of the field's stubborn problems: continual learning without catastrophic forgetting.

Some of the computational ideas behind this work have their own posts: [the two speeds of learning](/blog/2026/two-speeds-of-learning/) and [model-based and model-free learning](/blog/2026/model-based-model-free/).

*Thanks for reading.*

## References

<div class="refs" markdown="1">
1. Kumar, A., Kumar, A. D., Sannamath, S., and Kumar, N. (2026). Contextual cues and transition statistics drive expression of competing motor memories. *iScience*, 29(7), 116281.
</div>
