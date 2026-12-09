"""Hash map : le squelette à compléter (leçon « Concevoir une hash map »).

Remplace chaque `raise NotImplementedError` par ton code, puis lance :
    python3 -m unittest test_hash_map -v
"""


class Item:
    """Une paire clé-valeur rangée dans un bucket."""

    def __init__(self, key, value):
        """Garde `key` et `value` dans deux attributs du même nom."""
        raise NotImplementedError


class HashTable:
    """Une hash map à clés entières, avec chaining (chaînage) des collisions."""

    def __init__(self, size=8):
        """Prépare la table vide.

        Attributs attendus :
        - `size` : le nombre de buckets ;
        - `table` : une liste de `size` buckets, chacun une liste d’`Item` ;
        - `count` : le nombre de clés rangées (pour le load factor).
        """
        raise NotImplementedError

    def _hash_function(self, key):
        """Renvoie le numéro du bucket de `key` : `key % size`."""
        raise NotImplementedError

    def set(self, key, value):
        """Range `value` sous `key`.

        Si la clé est déjà dans son bucket, remplace la valeur. Sinon, ajoute
        un `Item` au bout du bucket. Ensuite, si le nombre de clés dépasse les
        deux tiers de `size`, double la taille avec `_resize`.
        """
        raise NotImplementedError

    def get(self, key):
        """Renvoie la valeur de `key`, ou lève `KeyError` si elle est absente."""
        raise NotImplementedError

    def remove(self, key):
        """Retire `key`, ou lève `KeyError` si elle est absente."""
        raise NotImplementedError

    def __len__(self):
        """Renvoie le nombre de clés : `len(table)` appelle cette méthode."""
        raise NotImplementedError

    def _resize(self, new_size):
        """Passe à `new_size` buckets et re-hache chaque item : `key % size` a changé."""
        raise NotImplementedError
