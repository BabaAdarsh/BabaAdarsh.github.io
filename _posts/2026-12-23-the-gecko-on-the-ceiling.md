---
layout: post
date: 2026-12-23 09:00:00 -0500
title: "The gecko on the ceiling: sticking without glue, and a tail that saves a slip"
tags: [natures athletes, gecko, adhesion, biomechanics, tail]
---

<div class="series-note">
<b>Nature's Athletes</b>, post two. Each post takes one animal and one remarkable movement skill, and asks what physics, biomechanics and neuroscience each have to say about it. The boxes marked <i>Going deeper</i> are optional extra depth for specialists.
</div>

Anyone who has spent an evening in a warm country has seen it. A small lizard runs straight up a wall, crosses onto the ceiling, and stops there, upside down, perfectly at ease. Then it turns its head, waits, and darts off after an insect. It does this on painted plaster, on wood, and on glass that a fly would struggle to hold on to.

There is no glue on a gecko's feet. There are no suction cups and no claws digging into glass. Yet the same feet that hold the animal on the ceiling let go cleanly, many times a second, as it runs. Sticking is only half of the problem. A foot that sticks well and cannot let go is a trap. The gecko solves both halves at once, and the way it does so says something interesting about how much of movement control can be built into the body itself.

## A foot made of hair

Look at the underside of a gecko's toe under a microscope and you see rows of thin plates. Look closer and each plate is covered in tiny hairs called setae, hundreds of thousands of them on each foot. Look closer still and each seta splits at its tip into hundreds of even finer branches, each ending in a flat pad only about 200 nanometres across, a few hundred times thinner than a human hair.

In 2000, Kellar Autumn, Robert Full and colleagues managed to measure the force produced by a single seta (Autumn et al., 2000). One hair could hold about 200 micronewtons, about the weight of a grain of rice. That sounds like nothing. But multiplied across all the setae on one foot, it means that if every hair were engaged at once, a single foot could in principle hold about 10 kg. A gecko weighs at most a few hundred grams, so it needs only a small fraction of its hairs to be attached at any moment. The safety margin is enormous.

## Sticking with the weakest force in chemistry

What holds each tiny pad to the wall? The answer turned out to be one of the weakest forces in physics: the van der Waals force, the faint attraction that appears between any two surfaces that are brought extremely close together. It is so weak that we rarely notice it. It only becomes useful when the contact is very intimate, which is exactly what the branching hairs achieve. Instead of one big foot touching a few high points of a rough wall, millions of tiny pads each find their own patch to press against.

The evidence came from a neat experiment. Setae stuck about equally well to two surfaces with very different chemistry, one that attracts water and one that repels it. If the gecko relied on a thin film of water, as a wet finger does on glass, it should have stuck far better to the water-attracting surface. It did not, which pointed to van der Waals forces as the main source of adhesion (Autumn et al., 2002).

<div class="deeper">
<span class="deeper-label">Going deeper</span>
<p>Later measurements on single spatulae found that adhesion rises with humidity, which suggests that thin layers of adsorbed water add to the van der Waals contribution under natural conditions (Huber et al., 2005). The branching geometry matters as much as the force itself. Splitting one contact into many small ones lets the pads conform to roughness at many length scales, and makes the total adhesion far less sensitive to dirt or to a single flawed contact. The setae also clean themselves: geckos with dirty feet recover much of their stickiness after a few steps on a clean surface, because particles stick more strongly to the wall than to the hairs (Hansen and Autumn, 2005).</p>
</div>

## The trick is in the angle

Here is the part I find most elegant. Gecko setae do not simply stick whenever they touch. They stick when the foot is pressed onto the surface and then dragged slightly along it, towards the body. In that position the hair shafts lie at a shallow angle and the pads lie flat against the surface. Pull the foot back towards the body and the grip gets stronger. Change the angle of the hair shaft past about 30 degrees and the seta lets go with almost no force at all (Autumn et al., 2000).

This makes gecko adhesion directional. The foot holds firmly when it is loaded in one direction and releases freely in another. Engineers call this frictional adhesion: the amount of adhesion depends on how hard the foot is pulled along the surface (Autumn et al., 2006). The gecko uses it by curling its toes. To detach, it peels each toe up from the tip backwards, a movement called digital hyperextension, much as you would peel a strip of tape rather than pulling it straight off (Russell, 1975). The hairs at the peeling edge pass their release angle a few at a time, and the toe comes free cleanly.

Think about what this means for control. The gecko does not need to decide, for each of millions of hairs, when to grip and when to let go. It needs only to put the foot down, pull it slightly inwards, and later peel it up. The physics of the hairs does the rest.

## The tail as an emergency fifth leg

Gecko feet are not perfect. Run across a patch of dust or a slippery leaf and a foot can lose its grip. What happens next was studied by Ardian Jusufi and colleagues, who filmed geckos running up a vertical wall that included a slippery section (Jusufi et al., 2008). When the front feet slipped, the gecko's body began to pitch backwards, away from the wall, which on a cliff or a tree trunk would end in a fall. Instead, the tail swung in and pressed against the wall. Acting like a kickstand, it stopped the body from rotating away and let the gecko recover and keep climbing.

The same study showed a second use. A gecko that falls upside down can turn itself over in mid air by swinging its tail in a circle, which makes the body rotate the opposite way. In the previous post, on the falling cat, I described how a body with no spin can still turn over by changing shape. The gecko does it with one large appendage instead of a bending spine, and it does it very quickly.

<div class="deeper">
<span class="deeper-label">Going deeper</span>
<p>The tail response to a slip is a nice example of a control problem in which delay matters. Once the front feet lose grip, the body rotates away from the wall under gravity, and the rotation grows with time. A slow, carefully computed correction would arrive too late. A fast, stereotyped response that brings the tail into contact limits the rotation and buys time for the feet to regain grip. In the language of feedback control, the tail adds a large, quickly available corrective torque, and the wall itself supplies the support once contact is made.</p>
</div>

## What the nervous system does, and does not, have to do

It is worth being honest about how little we know of the gecko brain in all of this. Most of the research has focused on the hairs and the mechanics, and far less on the neural circuits that place the feet and swing the tail. But the mechanics already tell us something about what the nervous system needs to do.

A useful comparison is the way humans brace. In an earlier post, <a href="/blog/2026/why-we-brace-when-unsure/">Why we brace when unsure</a>, I described how stiffening the muscles around a joint gives an instant mechanical response to a push, before any reflex has had time to act. The body's own properties take over part of the job of control, and they do it with no delay. The gecko foot is an extreme version of the same idea. Its grip depends on how the foot is loaded, so a foot that starts to slide backwards automatically grips harder, with no signal from the brain required. The nervous system's job is moved up a level: choose where to place the foot, load it in the right direction, peel it at the right moment, and save the fast emergency responses, like the tail, for the rare moments when the mechanics fail.

This division of labour is one reason why geckos have inspired so many engineers. Climbing robots built with directional, gecko-like adhesive pads can scale smooth vertical surfaces such as glass with a fairly simple control scheme, because the pads themselves provide the right grip when loaded the right way (Kim et al., 2008). The same principle, design the body so the physics helps, runs through much of the movement neuroscience I work on, from how muscles resist sudden pushes to how a robot like the Kinarm can probe the feedback that the brain adds on top.

## What the gecko teaches us

The gecko shows that a hard control problem can sometimes be made easy by building the solution into the body. Physics provides a weak force that becomes strong when contact is intimate. Biomechanics provides a branching, angled structure that makes that force switch on and off with the direction of pull. The nervous system, freed from managing millions of contacts, can concentrate on where to step and how to recover when something goes wrong.

The next time you see a gecko on a ceiling, notice how it runs: each foot pressed and pulled, each toe peeled away, and a tail held ready just in case.

<div class="series-note">
Next in <b>Nature's Athletes</b>: the leaping monkey, and how it judges a gap between branches before it jumps. You can watch a model of that decision on the <a href="/">home page</a> of this site. Subscribe via <a href="/feed.xml">RSS</a>.
</div>

## References

<div class="refs" markdown="1">
1. Autumn, K., Liang, Y. A., Hsieh, S. T., Zesch, W., Chan, W. P., Kenny, T. W., Fearing, R., and Full, R. J. (2000). Adhesive force of a single gecko foot-hair. *Nature*, 405(6787), 681-685.
2. Autumn, K., Sitti, M., Liang, Y. A., Peattie, A. M., Hansen, W. R., Sponberg, S., Kenny, T. W., Fearing, R., Israelachvili, J. N., and Full, R. J. (2002). Evidence for van der Waals adhesion in gecko setae. *Proceedings of the National Academy of Sciences*, 99(19), 12252-12256.
3. Huber, G., Mantz, H., Spolenak, R., Mecke, K., Jacobs, K., Gorb, S. N., and Arzt, E. (2005). Evidence for capillarity contributions to gecko adhesion from single spatula nanomechanical measurements. *Proceedings of the National Academy of Sciences*, 102(45), 16293-16296.
4. Hansen, W. R., and Autumn, K. (2005). Evidence for self-cleaning in gecko setae. *Proceedings of the National Academy of Sciences*, 102(2), 385-389.
5. Autumn, K., Dittmore, A., Santos, D., Spenko, M., and Cutkosky, M. (2006). Frictional adhesion: a new angle on gecko attachment. *Journal of Experimental Biology*, 209(18), 3569-3579.
6. Russell, A. P. (1975). A contribution to the functional analysis of the foot of the Tokay, *Gekko gecko* (Reptilia: Gekkonidae). *Journal of Zoology*, 176(4), 437-476.
7. Jusufi, A., Goldman, D. I., Revzen, S., and Full, R. J. (2008). Active tails enhance arboreal acrobatics in geckos. *Proceedings of the National Academy of Sciences*, 105(11), 4215-4219.
8. Kim, S., Spenko, M., Trujillo, S., Heyneman, B., Santos, D., and Cutkosky, M. R. (2008). Smooth vertical surface climbing with directional adhesion. *IEEE Transactions on Robotics*, 24(1), 65-74.
</div>
