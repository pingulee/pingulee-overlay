"""Map upgraded spell variants to the supported spell family and assets."""
def canonical_spell_id(identifier):
    if not identifier:
        return identifier
    if 'SummonerFlash' in identifier or 'HextechFlash' in identifier:
        return 'SummonerFlash'
    if 'SummonerSmite' in identifier:
        return 'SummonerSmite'
    if 'SummonerTeleport' in identifier:
        return 'SummonerTeleport'
    return identifier


SUPPORTED_SPELLS = frozenset(('SummonerBarrier','SummonerBoost','SummonerDot',
    'SummonerExhaust','SummonerFlash','SummonerHaste','SummonerHeal',
    'SummonerSmite','SummonerTeleport'))


class SpellLoadouts:
    """Keep the first supported D/F selection for each player in a match."""
    def __init__(self):
        self.initial = {}
        self.last_game_time = None

    def apply(self, snapshot):
        now = float(snapshot.game_time)
        if self.last_game_time is not None and now < self.last_game_time-5:
            self.initial.clear()
        self.last_game_time = now
        active = set()
        for player in snapshot.players:
            identity = (player.slot, player.champion_id)
            active.add(identity)
            spells = self.initial.setdefault(identity,{})
            for field in ('spell_d_id','spell_f_id'):
                current = canonical_spell_id(getattr(player,field,None))
                if field not in spells and current in SUPPORTED_SPELLS:
                    spells[field] = current
                setattr(player,field,spells.get(field,current))
        self.initial = {identity:spells for identity,spells in self.initial.items()
                        if identity in active}
        return snapshot
