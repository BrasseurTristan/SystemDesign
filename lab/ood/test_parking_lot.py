"""Tests de la leçon « Concevoir un parking ».

Lance-les depuis lab/ood :  python3 -m unittest test_parking_lot -v
"""
import unittest

from parking_lot import Bus, Car, Level, Motorcycle, ParkingLot, ParkingSpot, Vehicle, VehicleSize

M, C, L = VehicleSize.MOTORCYCLE, VehicleSize.COMPACT, VehicleSize.LARGE


def numbers(vehicle):
    return [spot.spot_number for spot in vehicle.spots_taken]


class TestVehicles(unittest.TestCase):

    def test_vehicle_abstrait(self):
        """On ne peut pas créer un Vehicle : can_fit_in_spot est abstraite."""
        with self.assertRaises(TypeError):
            Vehicle(VehicleSize.COMPACT, 'AB-123-CD', 1)

    def test_attributs(self):
        """Chaque véhicule a sa plaque, son spot_size et une liste spots_taken vide."""
        bus = Bus('BUS-1')
        self.assertIsInstance(bus, Vehicle)
        self.assertEqual(bus.license_plate, 'BUS-1')
        self.assertEqual(bus.spot_size, 5)
        self.assertEqual(Car('C').spot_size, 1)
        self.assertEqual(Motorcycle('M').spot_size, 1)
        self.assertEqual(bus.spots_taken, [])

    def test_can_fit_in_spot(self):
        """Moto partout, voiture en compacte ou large, bus en large seulement."""
        level = Level(0, [M, C, L])
        moto, compact, large = level.spots
        self.assertEqual([moto.row, moto.spot_number, moto.size], [0, 0, M])
        self.assertIs(moto.level, level)
        fits = {
            'moto': [Motorcycle('M').can_fit_in_spot(s) for s in level.spots],
            'voiture': [Car('C').can_fit_in_spot(s) for s in level.spots],
            'bus': [Bus('B').can_fit_in_spot(s) for s in level.spots],
        }
        self.assertEqual(fits, {
            'moto': [True, True, True],
            'voiture': [False, True, True],
            'bus': [False, False, True],
        })

    def test_place_occupee(self):
        """can_fit_vehicle refuse une place occupée."""
        level = Level(0, [L])
        spot = level.spots[0]
        self.assertIsInstance(spot, ParkingSpot)
        self.assertTrue(spot.can_fit_vehicle(Car('C1')))
        self.assertTrue(level.park_vehicle(Car('C1')))
        self.assertFalse(spot.is_available())
        self.assertFalse(spot.can_fit_vehicle(Car('C2')))


class TestLevel(unittest.TestCase):

    def test_plus_petite_place_moto(self):
        """Une moto prend la place moto, pas la large ni la compacte."""
        level = Level(0, [L, C, M])
        moto = Motorcycle('M')
        self.assertTrue(level.park_vehicle(moto))
        self.assertEqual(numbers(moto), [2])

    def test_plus_petite_place_voiture(self):
        """Une voiture prend une compacte plutôt qu’une large."""
        level = Level(0, [L, L, C, M])
        car = Car('C')
        self.assertTrue(level.park_vehicle(car))
        self.assertEqual(numbers(car), [2])

    def test_voiture_laisse_la_place_au_bus(self):
        """Une voiture puis un bus : la voiture ne doit pas gâcher les 5 larges."""
        level = Level(0, [L, L, L, L, L, C])
        self.assertTrue(level.park_vehicle(Car('C')))
        bus = Bus('B')
        self.assertTrue(level.park_vehicle(bus), 'la voiture a pris une place large')
        self.assertEqual(numbers(bus), [0, 1, 2, 3, 4])

    def test_bus_cinq_larges_consecutives(self):
        """Le bus prend 5 places larges qui se suivent, toutes dans spots_taken."""
        level = Level(0, [L, L, L, L, C, L, L, L, L, L])
        bus = Bus('B')
        self.assertTrue(level.park_vehicle(bus))
        self.assertEqual(numbers(bus), [5, 6, 7, 8, 9])
        self.assertTrue(all(level.spots[i].vehicle is bus for i in range(5, 10)))
        self.assertEqual(level.available_spots, 5)

    def test_bus_places_eparpillees(self):
        """5 places larges libres mais éparpillées : le bus est refusé."""
        level = Level(0, [L, C, L, C, L, C, L, C, L, C])
        self.assertFalse(level.park_vehicle(Bus('B')))
        self.assertEqual(level.available_spots, 10)

    def test_bus_meme_rangee(self):
        """Pas de bus à cheval sur deux rangées (SPOTS_PER_ROW = 10)."""
        self.assertEqual(Level.SPOTS_PER_ROW, 10)
        level = Level(0, [C] * 7 + [L] * 3 + [L] * 2 + [C] * 8)
        self.assertEqual(level.spots[10].row, 1)
        self.assertFalse(level.park_vehicle(Bus('B')))
        level = Level(0, [C] * 7 + [L] * 3 + [L] * 5 + [C] * 5)
        bus = Bus('B')
        self.assertTrue(level.park_vehicle(bus))
        self.assertEqual(numbers(bus), [10, 11, 12, 13, 14])

    def test_depart(self):
        """clear_spots rend toutes les places du bus et met le compteur à jour."""
        level = Level(0, [L] * 5)
        bus = Bus('B')
        self.assertTrue(level.park_vehicle(bus))
        self.assertEqual(level.available_spots, 0)
        bus.clear_spots()
        self.assertEqual(bus.spots_taken, [])
        self.assertTrue(all(spot.is_available() for spot in level.spots))
        self.assertEqual(level.available_spots, 5)
        self.assertTrue(level.park_vehicle(Bus('B2')))


class TestParkingLot(unittest.TestCase):

    def test_niveaux_dans_l_ordre(self):
        """Le parking essaie chaque niveau dans l’ordre."""
        first, second = Level(0, [C]), Level(1, [C, C])
        lot = ParkingLot([first, second])
        a, b, c = Car('A'), Car('B'), Car('C')
        self.assertTrue(lot.park_vehicle(a))
        self.assertTrue(lot.park_vehicle(b))
        self.assertTrue(lot.park_vehicle(c))
        self.assertIs(a.spots_taken[0].level, first)
        self.assertIs(b.spots_taken[0].level, second)
        self.assertIs(c.spots_taken[0].level, second)

    def test_parking_plein(self):
        """Aucun niveau ne convient : park_vehicle renvoie False, sans exception."""
        lot = ParkingLot([Level(0, [M]), Level(1, [C])])
        self.assertTrue(lot.park_vehicle(Car('A')))
        self.assertFalse(lot.park_vehicle(Car('B')))
        self.assertFalse(lot.park_vehicle(Bus('C')))
        self.assertTrue(lot.park_vehicle(Motorcycle('D')))
        self.assertFalse(lot.park_vehicle(Motorcycle('E')))


if __name__ == '__main__':
    unittest.main()
