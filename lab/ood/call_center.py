"""Centre d’appels : le squelette à compléter (leçon « Concevoir un centre d’appels »).

Remplace chaque `raise NotImplementedError` par ton code, puis lance :
    python3 -m unittest test_call_center -v
"""
from abc import ABCMeta, abstractmethod  # pour rendre Employee abstraite
from collections import deque  # pour la file d’attente
from enum import Enum


class Rank(Enum):
    """Les rangs (déjà écrits), du plus bas au plus haut."""

    OPERATOR = 0
    SUPERVISOR = 1
    DIRECTOR = 2


class CallState(Enum):
    """Les états d’un appel (déjà écrits)."""

    READY = 0
    IN_PROGRESS = 1
    COMPLETE = 2


class Call:
    """Un appel : le rang requis, l’état et l’employé qui le traite."""

    def __init__(self, rank):
        """Garde `rank`, `state = CallState.READY` et `employee = None`."""
        raise NotImplementedError


class Employee(metaclass=ABCMeta):
    """Le tronc commun des employés : une abstract class (classe abstraite).

    À toi de marquer `escalate_call` avec `@abstractmethod` : `Employee(...)`
    doit alors lever `TypeError`.
    """

    def __init__(self, employee_id, name, rank):
        """Garde `employee_id`, `name`, `rank`, `call = None` et `call_center = None`.

        C’est le `CallCenter` qui se présente à chaque employé, dans son constructeur.
        """
        raise NotImplementedError

    def take_call(self, call):
        """Prend l’appel : `self.call`, `call.employee`, et l’état IN_PROGRESS."""
        raise NotImplementedError

    def complete_call(self):
        """Raccroche : l’appel passe COMPLETE, l’employé est libre, et le centre est
        prévenu avec `notify_call_completed(call, self)`."""
        raise NotImplementedError

    def escalate_call(self):
        """Passe l’appel au rang suivant (chaque sous-classe sait lequel)."""
        raise NotImplementedError

    def _escalate_call(self, next_rank):
        """Le travail commun de l’escalade : l’appel prend le rang `next_rank`, redevient
        READY sans employé, l’employé est libre, et le centre est prévenu avec
        `notify_call_escalated(call, self)`."""
        raise NotImplementedError


class Operator(Employee):
    def __init__(self, employee_id, name):
        raise NotImplementedError

    def escalate_call(self):
        """Escalade vers SUPERVISOR."""
        raise NotImplementedError


class Supervisor(Employee):
    def __init__(self, employee_id, name):
        raise NotImplementedError

    def escalate_call(self):
        """Escalade vers DIRECTOR."""
        raise NotImplementedError


class Director(Employee):
    def __init__(self, employee_id, name):
        raise NotImplementedError

    def escalate_call(self):
        """Lève `ValueError` : un director sait traiter tous les appels."""
        raise NotImplementedError


class CallCenter:
    """Le centre : trois listes d’employés et la file des appels en attente."""

    def __init__(self, operators, supervisors, directors):
        """Garde les trois listes et `queued_calls`, une `deque` vide.
        Renseigne `call_center` de chaque employé."""
        raise NotImplementedError

    def dispatch_call(self, call):
        """Donne l’appel au premier employé libre de son rang, sinon du rang au-dessus.

        Ne descend jamais sous le rang de l’appel. Personne de libre : l’appel
        attend au bout de `queued_calls`. Rang invalide : `ValueError`.
        """
        raise NotImplementedError

    def _dispatch_call(self, call, employees):
        """Donne l’appel au premier de `employees` dont `call` est None, et le renvoie ; sinon None."""
        raise NotImplementedError

    def notify_call_escalated(self, call, employee):
        """Un appel a été escaladé par `employee` : le redistribuer, puis donner du
        travail à l’employé libéré."""
        raise NotImplementedError

    def notify_call_completed(self, call, employee):
        """`employee` a raccroché : lui donner du travail."""
        raise NotImplementedError

    def dispatch_queued_call_to_newly_freed_employee(self, employee):
        """Donne à `employee` le plus ancien appel en attente qu’il sait traiter
        (rang de l’appel ≤ son rang), le retire de la file et le renvoie ; sinon None."""
        raise NotImplementedError
