"""Tests de la leçon « Concevoir un jeu de cartes ».

Lance-les depuis lab/ood :  python3 -m unittest test_deck_of_cards -v
"""
import random
import time
import unittest

from deck_of_cards import BlackJackCard, BlackJackHand, Card, Deck, Hand, Suit

ACE, JACK, QUEEN, KING = 1, 11, 12, 13


def cards(*values):
    return [BlackJackCard(value, Suit.HEART) for value in values]


def full_deck():
    return [BlackJackCard(value, suit) for suit in Suit for value in range(1, 14)]


class TestCards(unittest.TestCase):

    def test_card_abstraite(self):
        """On ne peut pas créer une Card : value est abstraite."""
        with self.assertRaises(TypeError):
            Card(5, Suit.HEART)

    def test_valeurs_blackjack(self):
        """Figures = 10, as = 1, les autres gardent leur valeur."""
        ace, seven, jack, king = cards(ACE, 7, JACK, KING)
        self.assertIsInstance(ace, Card)
        self.assertEqual([c.value for c in (ace, seven, jack, king)], [1, 7, 10, 10])
        self.assertTrue(ace.is_ace())
        self.assertFalse(seven.is_ace())
        self.assertTrue(jack.is_face_card())
        self.assertTrue(king.is_face_card())
        self.assertFalse(seven.is_face_card())
        self.assertTrue(ace.is_available)
        self.assertIs(ace.suit, Suit.HEART)

    def test_valeur_invalide(self):
        """Une valeur hors de 1 à 13 lève ValueError."""
        for bad in (0, 14):
            with self.assertRaises(ValueError):
                BlackJackCard(bad, Suit.SPADE)


class TestHands(unittest.TestCase):

    def test_hand_score(self):
        """Hand.score additionne les valeurs ; add_card ajoute une carte."""
        hand = Hand(cards(7, KING))
        self.assertEqual(hand.score(), 17)
        hand.add_card(cards(3)[0])
        self.assertEqual(hand.score(), 20)

    def test_possible_scores(self):
        """possible_scores compte chaque as à 1 ou à 11 (liste triée, sans doublon)."""
        self.assertEqual(BlackJackHand(cards(ACE, 5)).possible_scores(), [6, 16])
        self.assertEqual(BlackJackHand(cards(ACE, ACE)).possible_scores(), [2, 12, 22])
        self.assertEqual(BlackJackHand(cards(9, 4)).possible_scores(), [13])

    def test_score_blackjack(self):
        """As + Roi = 21 ; As + 7 + 8 = 16 ; As + As + 9 = 21."""
        self.assertIsInstance(BlackJackHand([]), Hand)
        self.assertEqual(BlackJackHand(cards(ACE, KING)).score(), 21)
        self.assertEqual(BlackJackHand(cards(ACE, 7, 8)).score(), 16)
        self.assertEqual(BlackJackHand(cards(ACE, ACE)).score(), 12)
        self.assertEqual(BlackJackHand(cards(ACE, ACE, 9)).score(), 21)

    def test_score_au_dessus_de_21(self):
        """Sans score ≤ 21, on renvoie le plus petit au-dessus."""
        self.assertEqual(BlackJackHand(cards(KING, QUEEN, 5)).score(), 25)
        self.assertEqual(BlackJackHand(cards(KING, QUEEN, ACE, ACE)).score(), 22)


class TestDeck(unittest.TestCase):

    def test_deal_card(self):
        """deal_card sert les cartes dans l’ordre, sans les retirer de la liste."""
        all_cards = full_deck()
        deck = Deck(all_cards)
        self.assertEqual(deck.remaining_cards(), 52)
        top = all_cards[0]
        first = deck.deal_card()
        self.assertEqual(len(deck.cards), 52, 'la carte reste dans la liste : seul deal_index avance')
        self.assertIs(first, top)
        self.assertFalse(first.is_available)
        self.assertEqual(deck.remaining_cards(), 51)
        for _ in range(51):
            deck.deal_card()
        self.assertEqual(deck.remaining_cards(), 0)
        self.assertIsNone(deck.deal_card())

    def test_shuffle(self):
        """shuffle mélange la liste en place, sans perdre de carte."""
        random.seed(7)
        all_cards = full_deck()
        before = list(all_cards)
        deck = Deck(all_cards)
        deck.shuffle()
        self.assertIs(deck.cards, all_cards, 'mélanger en place, pas créer une autre liste')
        self.assertNotEqual(deck.cards, before)
        self.assertEqual(sorted(map(id, deck.cards)), sorted(map(id, before)))

    def test_complexite(self):
        """Distribuer 5 000 paquets (260 000 cartes) en moins d’une seconde : O(1) par carte."""
        deck = Deck([card for _ in range(5000) for card in full_deck()])
        start = time.perf_counter()
        dealt = 0
        while deck.deal_card() is not None:
            dealt += 1
        elapsed = time.perf_counter() - start
        self.assertEqual(dealt, 260000)
        self.assertLess(elapsed, 1.0, '{:.2f} s : chaque carte distribuée décale la liste'.format(elapsed))


if __name__ == '__main__':
    unittest.main()
