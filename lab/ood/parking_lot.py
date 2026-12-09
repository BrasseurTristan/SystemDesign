"""Parking : le squelette à compléter (leçon « Concevoir un parking »).

Remplace chaque `raise NotImplementedError` par ton code, puis lance :
    python3 -m unittest test_parking_lot -v
"""
from abc import ABCMeta, abstractmethod  # pour rendre Vehicle abstraite
from enum import Enum


class VehicleSize(Enum):
    """Tailles des véhicules et des places (déjà écrites), de la plus petite à la plus grande."""

    MOTORCYCLE = 0
    COMPACT = 1
    LARGE = 2


class Vehicle(metaclass=ABCMeta):
    """Un véhicule : une abstract class (classe abstraite).

    À toi de marquer `can_fit_in_spot` avec `@abstractmethod` : `Vehicle(...)`
    doit alors lever `TypeError`.
    """

    def __init__(self, vehicle_size, license_plate, spot_size):
        """Garde `vehicle_size`, `license_plate`, `spot_size` (nombre de places à
        prendre) et `spots_taken`, une liste vide."""
        raise NotImplementedError

    def take_spot(self, spot):
        """Ajoute `spot` à `spots_taken`."""
        raise NotImplementedError

    def clear_spots(self):
        """Au départ : appelle `remove_vehicle()` sur chaque place prise, puis vide la liste."""
        raise NotImplementedError

    def can_fit_in_spot(self, spot):
        """Vrai si le véhicule tient dans cette place (selon `spot.size`)."""
        raise NotImplementedError


class Motorcycle(Vehicle):
    """Une moto : 1 place, tient partout."""

    def __init__(self, license_plate):
        raise NotImplementedError

    def can_fit_in_spot(self, spot):
        raise NotImplementedError


class Car(Vehicle):
    """Une voiture : 1 place, compacte ou large."""

    def __init__(self, license_plate):
        raise NotImplementedError

    def can_fit_in_spot(self, spot):
        raise NotImplementedError


class Bus(Vehicle):
    """Un bus : 5 places larges consécutives (`spot_size=5`)."""

    def __init__(self, license_plate):
        raise NotImplementedError

    def can_fit_in_spot(self, spot):
        raise NotImplementedError


class ParkingSpot:
    """Une place : son niveau, sa rangée, son numéro, sa taille et (au plus) un véhicule."""

    def __init__(self, level, row, spot_number, size):
        """Garde `level`, `row`, `spot_number`, `size` (une VehicleSize) et `vehicle = None`."""
        raise NotImplementedError

    def is_available(self):
        """Vrai si aucun véhicule n’occupe la place."""
        raise NotImplementedError

    def can_fit_vehicle(self, vehicle):
        """Faux si la place est occupée ; sinon, demande au véhicule s’il y tient."""
        raise NotImplementedError

    def park_vehicle(self, vehicle):
        """Occupe la place et l’ajoute aux `spots_taken` du véhicule."""
        raise NotImplementedError

    def remove_vehicle(self):
        """Libère la place et prévient le niveau (`spot_freed()`)."""
        raise NotImplementedError


class Level:
    """Un niveau du parking : une liste de places, rangées par 10."""

    SPOTS_PER_ROW = 10

    def __init__(self, floor, spot_sizes):
        """Crée une `ParkingSpot` par taille de `spot_sizes` (une liste de VehicleSize).

        La place i a le numéro `i` et la rangée `i // SPOTS_PER_ROW`.
        Garde `floor`, `spots` et `available_spots` (le nombre de places libres).
        """
        raise NotImplementedError

    def spot_freed(self):
        """Une place vient de se libérer : met `available_spots` à jour."""
        raise NotImplementedError

    def park_vehicle(self, vehicle):
        """Gare le véhicule sur ce niveau. Renvoie True, ou False s’il n’y a pas de place."""
        raise NotImplementedError

    def _find_available_spot(self, vehicle):
        """Renvoie la place où garer le véhicule (la première de la suite pour un bus), ou None.

        Véhicule d’une place : la plus petite place libre qui lui convient.
        Bus : `spot_size` places consécutives libres où il tient, dans la même rangée.
        """
        raise NotImplementedError

    def _park_starting_at_spot(self, spot, vehicle):
        """Occupe `vehicle.spot_size` places à partir de `spot.spot_number`."""
        raise NotImplementedError


class ParkingLot:
    """Le parking : une liste de niveaux."""

    def __init__(self, levels):
        """Garde la liste `levels`."""
        raise NotImplementedError

    def park_vehicle(self, vehicle):
        """Essaie chaque niveau dans l’ordre. Renvoie True, ou False si aucun n’accepte."""
        raise NotImplementedError
