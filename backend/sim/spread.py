"""Who hears the news, and when, through a simple social network."""
from __future__ import annotations

import numpy as np


def build_network(n: int, k: int, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """Each trader follows k others. A few traders are influencers with many followers.

    Returns (follows, influence): follows has shape (n, k), influence has shape (n,).
    """
    influence = rng.pareto(1.5, n) + 1.0
    p = influence / influence.sum()
    follows = rng.choice(n, size=(n, k), p=p)
    return follows, influence


def hear_step(heard: np.ndarray, follows: np.ndarray, speed: np.ndarray, social: np.ndarray,
              rng: np.random.Generator) -> np.ndarray:
    """Return a mask of traders who hear the news for the first time on this tick."""
    friends_heard = heard[follows].mean(axis=1)
    p = 1.0 - (1.0 - speed) * (1.0 - social * friends_heard)
    return (~heard) & (rng.random(heard.size) < p)


def herd_step(mood: np.ndarray, follows: np.ndarray, herd: np.ndarray) -> np.ndarray:
    """Move each trader's mood a little toward the mood of the people they follow."""
    return mood + herd * (mood[follows].mean(axis=1) - mood)
