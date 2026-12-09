"""LRU cache : le squelette à compléter (leçon « Concevoir un LRU cache »).

Remplace chaque `raise NotImplementedError` par ton code, puis lance :
    python3 -m unittest test_lru_cache -v
"""


class Node:
    """Un nœud de la liste doublement chaînée : une requête et ses résultats."""

    def __init__(self, query, results):
        """Garde `query` et `results`, avec `prev` et `next` à None.

        Le nœud garde sa requête : à l’éviction, on part de la queue de la
        liste et il faut savoir quelle clé retirer du dict.
        """
        raise NotImplementedError


class LinkedList:
    """Une doubly linked list (liste doublement chaînée).

    `head` est l’entrée la plus récente, `tail` la plus ancienne.
    Chaque méthode doit marcher avec une liste vide ou à un seul nœud.
    """

    def __init__(self):
        """Une liste vide : `head` et `tail` valent None."""
        raise NotImplementedError

    def move_to_front(self, node):
        """Décroche `node` de sa place (grâce à `prev` et `next`) et le pose en tête. O(1)."""
        raise NotImplementedError

    def append_to_front(self, node):
        """Pose un nouveau nœud en tête. O(1)."""
        raise NotImplementedError

    def remove_from_tail(self):
        """Retire le nœud de queue (le moins récemment utilisé). O(1)."""
        raise NotImplementedError


class Cache:
    """Le LRU cache : un dict pour trouver, une liste pour l’ordre d’usage."""

    def __init__(self, MAX_SIZE):
        """Attributs attendus : `MAX_SIZE`, `size` (0), `lookup` (dict query → Node)
        et `linked_list` (une LinkedList vide)."""
        raise NotImplementedError

    def get(self, query):
        """Renvoie les résultats de `query` et la remet en tête, ou None si elle est absente."""
        raise NotImplementedError

    def set(self, results, query):
        """Range `results` sous `query` (attention à l’ordre des arguments, comme dans le Primer).

        Requête présente : met à jour ses résultats et la remet en tête, sans éviction.
        Requête nouvelle et cache plein : retire d’abord la queue, du dict puis de la liste.
        """
        raise NotImplementedError
