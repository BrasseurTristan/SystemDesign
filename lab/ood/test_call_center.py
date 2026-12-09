"""Tests de la leçon « Concevoir un centre d’appels ».

Lance-les depuis lab/ood :  python3 -m unittest test_call_center -v
"""
import time
import unittest

from call_center import Call, CallCenter, CallState, Director, Employee, Operator, Rank, Supervisor


def make_center(n_operators=2, n_supervisors=1, n_directors=1):
    operators = [Operator(i, 'Opérateur {}'.format(i)) for i in range(n_operators)]
    supervisors = [Supervisor(100 + i, 'Superviseur {}'.format(i)) for i in range(n_supervisors)]
    directors = [Director(200 + i, 'Directeur {}'.format(i)) for i in range(n_directors)]
    return CallCenter(operators, supervisors, directors), operators, supervisors, directors


def call(rank=Rank.OPERATOR):
    return Call(rank)


class TestClasses(unittest.TestCase):

    def test_employee_abstrait(self):
        """On ne peut pas créer un Employee : escalate_call est abstraite."""
        with self.assertRaises(TypeError):
            Employee(1, 'Alice', Rank.OPERATOR)

    def test_rangs_et_centre(self):
        """Chaque sous-classe a son rang ; le centre se présente à chaque employé."""
        center, operators, supervisors, directors = make_center(1, 1, 1)
        self.assertEqual([operators[0].rank, supervisors[0].rank, directors[0].rank],
                         [Rank.OPERATOR, Rank.SUPERVISOR, Rank.DIRECTOR])
        for employee in operators + supervisors + directors:
            self.assertIsInstance(employee, Employee)
            self.assertIs(employee.call_center, center)
            self.assertIsNone(employee.call)
        new_call = call()
        self.assertIs(new_call.state, CallState.READY)
        self.assertIsNone(new_call.employee)


class TestDispatch(unittest.TestCase):

    def test_operator_d_abord(self):
        """Un appel va au premier operator libre et passe IN_PROGRESS."""
        center, operators, supervisors, _ = make_center()
        first = call()
        center.dispatch_call(first)
        self.assertIs(operators[0].call, first)
        self.assertIs(first.employee, operators[0])
        self.assertIs(first.state, CallState.IN_PROGRESS)
        second = call()
        center.dispatch_call(second)
        self.assertIs(operators[1].call, second)
        self.assertIsNone(supervisors[0].call)

    def test_monte_au_rang_superieur(self):
        """Operators occupés : supervisor ; supervisors occupés : director."""
        center, _, supervisors, directors = make_center(n_operators=1)
        calls = [call() for _ in range(3)]
        for c in calls:
            center.dispatch_call(c)
        self.assertIs(calls[1].employee, supervisors[0])
        self.assertIs(calls[2].employee, directors[0])

    def test_ne_descend_jamais(self):
        """Un appel SUPERVISOR ou DIRECTOR ne va jamais à un rang plus bas."""
        center, operators, supervisors, directors = make_center(n_operators=1, n_supervisors=1)
        center.dispatch_call(call(Rank.SUPERVISOR))
        sup_call = call(Rank.SUPERVISOR)
        center.dispatch_call(sup_call)
        self.assertIs(sup_call.employee, directors[0], 'supervisor occupé : le director, pas l’operator')
        self.assertIsNone(operators[0].call)
        center2, _, supervisors2, directors2 = make_center()
        dir_call = call(Rank.DIRECTOR)
        center2.dispatch_call(dir_call)
        self.assertIs(dir_call.employee, directors2[0])
        self.assertIsNone(supervisors2[0].call)

    def test_file_d_attente(self):
        """Personne de libre : l’appel attend dans queued_calls, encore READY."""
        center, _, _, _ = make_center(1, 1, 1)
        for _ in range(3):
            center.dispatch_call(call())
        waiting = call()
        center.dispatch_call(waiting)
        self.assertEqual(list(center.queued_calls), [waiting])
        self.assertIs(waiting.state, CallState.READY)
        self.assertIsNone(waiting.employee)

    def test_rang_invalide(self):
        """Un rang invalide lève ValueError."""
        center, _, _, _ = make_center()
        with self.assertRaises(ValueError):
            center.dispatch_call(Call('VIP'))


class TestEscalade(unittest.TestCase):

    def test_operator_vers_supervisor(self):
        """L’operator escalade : l’appel passe SUPERVISOR et va au supervisor."""
        center, operators, supervisors, _ = make_center()
        c = call()
        center.dispatch_call(c)
        operators[0].escalate_call()
        self.assertIs(c.rank, Rank.SUPERVISOR)
        self.assertIs(c.employee, supervisors[0])
        self.assertIs(c.state, CallState.IN_PROGRESS)
        self.assertIsNone(operators[0].call)

    def test_supervisor_vers_director(self):
        """Le supervisor escalade à son tour : l’appel arrive au director."""
        center, operators, supervisors, directors = make_center()
        c = call()
        center.dispatch_call(c)
        operators[0].escalate_call()
        supervisors[0].escalate_call()
        self.assertIs(c.rank, Rank.DIRECTOR)
        self.assertIs(c.employee, directors[0])
        self.assertIsNone(supervisors[0].call)

    def test_director_ne_peut_pas_escalader(self):
        """Le director lève ValueError et garde l’appel."""
        center, _, _, directors = make_center()
        c = call(Rank.DIRECTOR)
        center.dispatch_call(c)
        with self.assertRaises(ValueError):
            directors[0].escalate_call()
        self.assertIs(directors[0].call, c)

    def test_escalade_libere_l_operator(self):
        """L’operator qui escalade reprend l’appel qui attendait."""
        center, operators, supervisors, directors = make_center(1, 1, 1)
        first = call()
        center.dispatch_call(first)
        center.dispatch_call(call())
        center.dispatch_call(call())
        waiting = call()
        center.dispatch_call(waiting)
        operators[0].escalate_call()
        self.assertEqual(list(center.queued_calls), [first], 'supervisor et director occupés : first attend')
        self.assertIs(operators[0].call, waiting)


class TestFin(unittest.TestCase):

    def test_complete_call(self):
        """complete_call passe l’appel COMPLETE et libère l’employé."""
        center, operators, _, _ = make_center()
        c = call()
        center.dispatch_call(c)
        operators[0].complete_call()
        self.assertIs(c.state, CallState.COMPLETE)
        self.assertIsNone(operators[0].call)

    def test_file_fifo_et_rang(self):
        """Un employé libéré prend le plus ancien appel qu’il sait traiter."""
        center, operators, supervisors, directors = make_center(1, 1, 1)
        for _ in range(3):
            center.dispatch_call(call())
        op1, sup2, op3 = call(), call(Rank.SUPERVISOR), call()
        for c in (op1, sup2, op3):
            center.dispatch_call(c)
        self.assertEqual(list(center.queued_calls), [op1, sup2, op3])
        operators[0].complete_call()
        self.assertIs(operators[0].call, op1)
        operators[0].complete_call()
        self.assertIs(operators[0].call, op3, 'un operator ne prend pas un appel SUPERVISOR')
        supervisors[0].complete_call()
        self.assertIs(supervisors[0].call, sup2)
        self.assertEqual(len(center.queued_calls), 0)

    def test_complexite(self):
        """250 000 appels mis en file puis servis en moins d’une seconde : O(1) par appel."""
        center, operators, _, _ = make_center(1, 1, 1)
        calls = [call() for _ in range(250000)]
        start = time.perf_counter()
        for c in calls:
            center.dispatch_call(c)
        served = 0
        while operators[0].call is not None:
            operators[0].complete_call()
            served += 1
        elapsed = time.perf_counter() - start
        self.assertEqual(served, 250000 - 2)
        self.assertLess(elapsed, 1.0, '{:.2f} s : retirer la tête de la file coûte O(n)'.format(elapsed))


if __name__ == '__main__':
    unittest.main()
