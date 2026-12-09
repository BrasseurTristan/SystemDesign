"""Tests de la leçon « Concevoir un LRU cache ».

Lance-les depuis lab/ood :  python3 -m unittest test_lru_cache -v
"""
import random
import time
import unittest
from collections import OrderedDict

from lru_cache import Cache, LinkedList, Node


def keys_from_head(linked_list):
    keys, node = [], linked_list.head
    while node is not None:
        keys.append(node.query)
        node = node.next
    return keys


def keys_from_tail(linked_list):
    keys, node = [], linked_list.tail
    while node is not None:
        keys.append(node.query)
        node = node.prev
    return keys


class TestLinkedList(unittest.TestCase):

    def test_node(self):
        """Node garde sa requête, ses résultats, prev et next."""
        node = Node('chat', 'résultats')
        self.assertEqual(node.query, 'chat')
        self.assertEqual(node.results, 'résultats')
        self.assertIsNone(node.prev)
        self.assertIsNone(node.next)

    def test_ordre_et_double_chainage(self):
        """append_to_front, move_to_front et remove_from_tail gardent prev et next cohérents."""
        lst = LinkedList()
        a, b, c = Node('a', 1), Node('b', 2), Node('c', 3)
        for node in (a, b, c):
            lst.append_to_front(node)
        self.assertEqual(keys_from_head(lst), ['c', 'b', 'a'])
        lst.move_to_front(a)
        self.assertEqual(keys_from_head(lst), ['a', 'c', 'b'])
        lst.move_to_front(c)
        self.assertEqual(keys_from_head(lst), ['c', 'a', 'b'])
        self.assertEqual(keys_from_tail(lst), ['b', 'a', 'c'])
        self.assertIsNone(lst.head.prev)
        self.assertIsNone(lst.tail.next)
        lst.remove_from_tail()
        self.assertEqual(keys_from_head(lst), ['c', 'a'])
        self.assertEqual(keys_from_tail(lst), ['a', 'c'])

    def test_un_seul_noeud(self):
        """Avec un seul nœud, head et tail sont le même ; le retirer vide la liste."""
        lst = LinkedList()
        node = Node('seul', 0)
        lst.append_to_front(node)
        self.assertIs(lst.head, node)
        self.assertIs(lst.tail, node)
        lst.move_to_front(node)
        self.assertIs(lst.head, node)
        lst.remove_from_tail()
        self.assertIsNone(lst.head)
        self.assertIsNone(lst.tail)


class TestCache(unittest.TestCase):

    def test_get_absent(self):
        """get sur une requête absente renvoie None (un miss)."""
        cache = Cache(2)
        self.assertIsNone(cache.get('chat'))

    def test_set_get(self):
        """set(results, query) puis get(query) renvoie les résultats."""
        cache = Cache(2)
        cache.set('résultats chat', 'chat')
        self.assertEqual(cache.get('chat'), 'résultats chat')

    def test_eviction_de_la_queue(self):
        """Cache plein : la requête la moins récemment utilisée est évincée."""
        cache = Cache(2)
        cache.set('A', 'a')
        cache.set('B', 'b')
        cache.set('C', 'c')
        self.assertIsNone(cache.get('a'))
        self.assertEqual(cache.get('b'), 'B')
        self.assertEqual(cache.get('c'), 'C')

    def test_get_compte_comme_usage(self):
        """Un get remet la requête en tête : c’est l’autre qui est évincée."""
        cache = Cache(2)
        cache.set('A', 'a')
        cache.set('B', 'b')
        cache.get('a')
        cache.set('C', 'c')
        self.assertEqual(cache.get('a'), 'A')
        self.assertIsNone(cache.get('b'))

    def test_mise_a_jour_sans_eviction(self):
        """set sur une requête présente met à jour sans évincer, et la remet en tête."""
        cache = Cache(2)
        cache.set('A', 'a')
        cache.set('B', 'b')
        cache.set('A2', 'a')
        self.assertEqual(cache.get('b'), 'B')
        self.assertEqual(cache.get('a'), 'A2')
        cache.set('C', 'c')
        self.assertIsNone(cache.get('b'))
        self.assertEqual(cache.get('a'), 'A2')

    def test_capacite_un(self):
        """Avec MAX_SIZE = 1, chaque nouvelle requête remplace la précédente."""
        cache = Cache(1)
        cache.set('A', 'a')
        cache.set('B', 'b')
        self.assertIsNone(cache.get('a'))
        self.assertEqual(cache.get('b'), 'B')

    def test_comme_ordereddict(self):
        """5 000 opérations au hasard donnent les mêmes réponses qu’un OrderedDict."""
        rnd = random.Random(42)
        cache, model, max_size = Cache(20), OrderedDict(), 20
        for step in range(5000):
            query = 'q{}'.format(rnd.randrange(40))
            if rnd.random() < 0.5:
                expected = model.get(query)
                if query in model:
                    model.move_to_end(query)
                self.assertEqual(cache.get(query), expected, 'opération {}'.format(step))
            else:
                results = 'r{}'.format(step)
                cache.set(results, query)
                model[query] = results
                model.move_to_end(query)
                if len(model) > max_size:
                    model.popitem(last=False)

    def test_complexite(self):
        """70 000 get et set sur un cache de 10 000 entrées en moins d’une seconde : O(1)."""
        n = 10000
        cache = Cache(n)
        start = time.perf_counter()
        for query in range(n):
            cache.set(query * 2, query)
        for _ in range(5):
            for query in range(n):
                cache.get(query)
        for query in range(n, 2 * n):
            cache.set(query * 2, query)
        elapsed = time.perf_counter() - start
        self.assertLess(elapsed, 1.0, '{:.2f} s : get ou set parcourt les entrées'.format(elapsed))
        self.assertIsNone(cache.get(0))
        self.assertEqual(cache.get(2 * n - 1), (2 * n - 1) * 2)


if __name__ == '__main__':
    unittest.main()
