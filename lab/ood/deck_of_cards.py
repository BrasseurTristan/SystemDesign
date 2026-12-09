"""Jeu de cartes : le squelette à compléter (leçon « Concevoir un jeu de cartes »).

Remplace chaque `raise NotImplementedError` par ton code, puis lance :
    python3 -m unittest test_deck_of_cards -v
"""
import random  # pour shuffle()
from abc import ABCMeta, abstractmethod  # pour rendre Card abstraite
from enum import Enum


class Suit(Enum):
    """Les 4 couleurs (déjà écrites)."""

    HEART = 0
    DIAMOND = 1
    CLUBS = 2
    SPADE = 3


class Card(metaclass=ABCMeta):
    """Une carte générique : une abstract class (classe abstraite).

    À toi de marquer la propriété `value` (et son setter) avec `@abstractmethod` :
    `Card(5, Suit.HEART)` doit alors lever `TypeError`.
    """

    def __init__(self, value, suit):
        """Range la valeur (via le setter `value`), la couleur `suit`, et `is_available = True`."""
        raise NotImplementedError

    @property
    def value(self):
        """Ce que vaut la carte : dépend du jeu."""
        raise NotImplementedError

    @value.setter
    def value(self, other):
        raise NotImplementedError


class BlackJackCard(Card):
    """Une carte de blackjack : valeur brute de 1 (as) à 13 (roi)."""

    def is_ace(self):
        """Vrai pour l’as (valeur brute 1)."""
        raise NotImplementedError

    def is_face_card(self):
        """Vrai pour le valet (11), la dame (12) et le roi (13)."""
        raise NotImplementedError

    @property
    def value(self):
        """1 pour l’as, 10 pour une figure, sinon la valeur brute."""
        raise NotImplementedError

    @value.setter
    def value(self, new_value):
        """Range la valeur brute dans `_value`, ou lève `ValueError` hors de 1 à 13."""
        raise NotImplementedError


class Hand:
    """Une main : une liste de cartes."""

    def __init__(self, cards):
        """Garde la liste `cards`."""
        raise NotImplementedError

    def add_card(self, card):
        """Ajoute une carte à la main."""
        raise NotImplementedError

    def score(self):
        """La somme des valeurs des cartes."""
        raise NotImplementedError


class BlackJackHand(Hand):
    """Une main de blackjack : c’est elle qui choisit si l’as vaut 1 ou 11."""

    BLACKJACK = 21

    def possible_scores(self):
        """Tous les totaux possibles, chaque as comptant 1 ou 11 : une liste triée, sans doublon."""
        raise NotImplementedError

    def score(self):
        """Le plus grand score ≤ 21 ; s’il n’y en a aucun, le plus petit au-dessus."""
        raise NotImplementedError


class Deck:
    """Le paquet : la liste des cartes et un index de distribution."""

    def __init__(self, cards):
        """Garde la liste `cards` et `deal_index = 0`."""
        raise NotImplementedError

    def remaining_cards(self):
        """Le nombre de cartes pas encore distribuées."""
        raise NotImplementedError

    def deal_card(self):
        """Renvoie `cards[deal_index]`, la marque indisponible et avance l’index.

        La carte reste dans la liste. Paquet vide : renvoie None.
        """
        raise NotImplementedError

    def shuffle(self):
        """Mélange la liste en place, avec `random.shuffle`."""
        raise NotImplementedError
