"""Tests de la leçon « Concevoir une hash map ».

Lance-les depuis lab/ood :  python3 -m unittest test_hash_map -v
"""
import time
import unittest

from hash_map import HashTable, Item


class TestHashMap(unittest.TestCase):

    def test_item(self):
        """Item garde sa clé et sa valeur."""
        item = Item(13, 'treize')
        self.assertEqual(item.key, 13)
        self.assertEqual(item.value, 'treize')

    def test_hash_function(self):
        """_hash_function renvoie key % size."""
        table = HashTable(8)
        self.assertEqual(table._hash_function(13), 5)
        self.assertEqual(table._hash_function(42), 2)

    def test_set_get(self):
        """set range une valeur, get la retrouve."""
        table = HashTable(8)
        table.set(13, 'a')
        table.set(42, 'b')
        self.assertEqual(table.get(13), 'a')
        self.assertEqual(table.get(42), 'b')

    def test_set_remplace(self):
        """set sur une clé présente remplace la valeur, sans doublon."""
        table = HashTable(8)
        table.set(13, 'a')
        table.set(13, 'b')
        self.assertEqual(table.get(13), 'b')
        self.assertEqual(len(table), 1)
        self.assertEqual(len(table.table[5]), 1)

    def test_get_cle_absente(self):
        """get sur une clé absente lève KeyError."""
        table = HashTable(8)
        table.set(1, 'a')
        with self.assertRaises(KeyError):
            table.get(9)

    def test_remove(self):
        """remove retire la clé ; une clé absente lève KeyError."""
        table = HashTable(8)
        table.set(13, 'a')
        table.set(21, 'b')
        table.remove(13)
        self.assertEqual(len(table), 1)
        self.assertEqual(table.get(21), 'b')
        with self.assertRaises(KeyError):
            table.get(13)
        with self.assertRaises(KeyError):
            table.remove(13)

    def test_collision_chainage(self):
        """13 et 21 tombent dans le bucket 5 et y sont chaînés."""
        table = HashTable(8)
        table.set(13, 'a')
        table.set(21, 'b')
        bucket = table.table[5]
        self.assertEqual(len(bucket), 2)
        self.assertTrue(all(isinstance(item, Item) for item in bucket))
        self.assertEqual(sorted(item.key for item in bucket), [13, 21])
        self.assertEqual(table.get(13), 'a')
        self.assertEqual(table.get(21), 'b')

    def test_redimensionnement(self):
        """Au-delà de 2/3 de remplissage, size double et chaque clé est re-hachée."""
        table = HashTable(8)
        for key in range(5):
            table.set(key, key * 10)
        self.assertEqual(table.size, 8, '5 clés sur 8 buckets : pas encore de resize')
        table.set(5, 50)
        self.assertEqual(table.size, 16, '6 clés sur 8 buckets dépassent les 2/3')
        self.assertEqual(len(table.table), 16)
        table.set(13, 130)
        for index, bucket in enumerate(table.table):
            for item in bucket:
                self.assertEqual(item.key % 16, index, 'clé {} mal rangée'.format(item.key))
        for key in range(6):
            self.assertEqual(table.get(key), key * 10)
        self.assertEqual(table.get(13), 130)

    def test_complexite(self):
        """50 000 set et get en moins d’une seconde : O(1) en moyenne."""
        table = HashTable(8)
        n = 50000
        start = time.perf_counter()
        for key in range(n):
            table.set(key, key)
        for key in range(n):
            self.assertEqual(table.get(key), key)
        elapsed = time.perf_counter() - start
        self.assertLess(elapsed, 1.0, '{:.2f} s : le load factor ne reste pas borné'.format(elapsed))


if __name__ == '__main__':
    unittest.main()
