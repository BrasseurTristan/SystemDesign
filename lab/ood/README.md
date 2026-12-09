# Object-oriented design : les exercices

Les exercices « Mettre en pratique » des leçons d'object-oriented design. Pour chaque sujet, tu as un squelette à compléter (`<sujet>.py`) et des tests (`test_<sujet>.py`) qui te disent si ton code est juste.

Il faut seulement Python 3.9 ou plus récent, sans bibliothèque externe.

## Lancer les tests

```bash
cd lab/ood
python3 -m unittest test_lru_cache -v
```

Avec le squelette, tous les tests sont en erreur (`NotImplementedError`). Remplace chaque `raise NotImplementedError` par ton code, classe par classe, et relance jusqu'à `OK`. Certains tests mesurent le temps : ils échouent si une opération promise en O(1) parcourt toute la structure.

Pour lancer tous les sujets d'un coup : `python3 -m unittest -v`.

## Les sujets

| Squelette | Tests | Leçon |
|---|---|---|
| `hash_map.py` | `test_hash_map.py` (9 tests) | Concevoir une hash map : chaining, load factor, redimensionnement |
| `deck_of_cards.py` | `test_deck_of_cards.py` (10 tests) | Concevoir un jeu de cartes : classe abstraite, score avec les as, distribution en O(1) |
| `lru_cache.py` | `test_lru_cache.py` (11 tests) | Concevoir un LRU cache : dict + liste doublement chaînée, eviction en O(1) |
| `parking_lot.py` | `test_parking_lot.py` (13 tests) | Concevoir un parking : polymorphisme, plus petite place, bus sur 5 places |
| `call_center.py` | `test_call_center.py` (14 tests) | Concevoir un centre d'appels : distribution, escalade, file d'attente en `deque` |
| `online_chat.py` | `test_online_chat.py` (12 tests) | Concevoir un serveur de chat : demandes d'ami, amitié symétrique, conversations |

Si tu as cassé un squelette, `git checkout -- lab/ood/<sujet>.py` le remet à neuf.
