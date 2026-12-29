# Render: pip install manim, then `python3 scripts/loaders.py` from the project folder.
import numpy as np, shutil, glob
from manim import *

GOLD_ = "#f4c542"
def gear(r, teeth):
    ring = VGroup(Circle(r, color=GOLD_, stroke_width=8), Circle(r * .35, color=WHITE))
    for i in range(teeth):
        a = TAU * i / teeth
        ring.add(Square(r * .25, color=GOLD_, fill_opacity=1).rotate(a).move_to(r * 1.12 * np.array([np.cos(a), np.sin(a), 0])))
    return ring

class Loader(Scene):
    def construct(self):
        self.camera.background_color = self.color
        name = Text(self.title, font_size=32, weight=BOLD).to_edge(DOWN, buff=.7)
        bar = Line(LEFT * 3, RIGHT * 3, color=GOLD_, stroke_width=10).to_edge(DOWN, buff=.3)
        self.art(name, Create(bar, run_time=5.5, rate_func=linear))

class COE(Loader):  # truss bridge builds itself
    color, title = "#8c1c13", "Ironspire College of Engineering"
    def art(self, name, bar):
        xs = range(-4, 5, 2)
        parts = [Line([-4, 0, 0], [4, 0, 0])] + [Line([x, 0, 0], [x + 1, 2, 0]) for x in xs[:-1]] + [Line([x + 1, 2, 0], [x + 2, 0, 0]) for x in xs[:-1]] + [Line([-3, 2, 0], [3, 2, 0])]
        self.play(LaggedStart(*[Create(p.set_stroke(GOLD_, 9)) for p in parts], lag_ratio=.2, run_time=5.5), bar, FadeIn(name))

class COS(Loader):  # electrons orbit a nucleus
    color, title = "#14417a", "Starfall College of Science"
    def art(self, name, bar):
        c = UP * .8
        orbits = [Ellipse(6, 1.8, color=WHITE).rotate(a).move_to(c) for a in (0, PI / 3, -PI / 3)]
        dots = [Dot(radius=.18, color=GOLD_).move_to(o.get_start()) for o in orbits]
        self.add(*orbits, Dot(c, radius=.4, color=GOLD_))
        self.play(*[MoveAlongPath(d, o, rate_func=linear, run_time=5.5) for d, o in zip(dots, orbits)], bar, FadeIn(name))

class CIT(Loader):  # meshed gears turn
    color, title = "#8a4b08", "Copperforge College of Industrial Technology"
    def art(self, name, bar):
        a, b = gear(1.4, 12).move_to([-1.55, .8, 0]), gear(1, 9).move_to([1.3, .8, 0])
        self.play(Rotate(a, TAU, run_time=5.5, rate_func=linear), Rotate(b, -TAU * 4 / 3, run_time=5.5, rate_func=linear), bar, FadeIn(name))

class CIE(Loader):  # a lantern lights up
    color, title = "#1f5c3f", "Lanternway College of Industrial Education"
    def art(self, name, bar):
        body = VGroup(RoundedRectangle(width=1.8, height=2.4, corner_radius=.5, color=GOLD_, stroke_width=9), Arc(.7, 0, PI, color=GOLD_).shift(UP * 1.3)).shift(UP * .6)
        glow = VGroup(*[Circle(r, stroke_width=0, fill_color=GOLD_, fill_opacity=.18).move_to(UP * .6) for r in (.4, .7, 1.1, 1.7)])
        self.play(Succession(Create(body, run_time=2.3), LaggedStart(*[GrowFromCenter(g) for g in glow], run_time=3.2, lag_ratio=.25)), FadeIn(name), bar)

class CAFA(Loader):  # an arch drawn like a compass sketch
    color, title = "#6b2160", "Amberleaf College of Architecture and Fine Arts"
    def art(self, name, bar):
        arches = [VGroup(Arc(r, 0, PI), Line([-r, 0, 0], [-r, -1, 0]), Line([r, 0, 0], [r, -1, 0])).set_stroke(c, 7).shift(UP * .3) for r, c in ((2.4, WHITE), (1.8, GOLD_), (1.2, WHITE))]
        self.play(LaggedStart(*[Create(x) for x in arches], lag_ratio=.35, run_time=5.5), bar, FadeIn(name))

class CLA(Loader):  # columns rise under a roof
    color, title = "#0f5661", "Harborlight College of Liberal Arts"
    def art(self, name, bar):
        cols = [Rectangle(width=.5, height=2.2, color=WHITE, fill_opacity=1).move_to([x, .2, 0]) for x in (-2.4, -.8, .8, 2.4)]
        roof = Polygon([-3.2, 1.45, 0], [0, 2.8, 0], [3.2, 1.45, 0], color=GOLD_, fill_opacity=1)
        self.play(Succession(LaggedStart(*[GrowFromEdge(c, DOWN) for c in cols], lag_ratio=.25, run_time=3.7), FadeIn(roof, shift=DOWN, run_time=1.8)), FadeIn(name), bar)

if __name__ == "__main__":
    out = "frontend/images/loaders"
    import os; os.makedirs(out, exist_ok=True)
    for cls in Loader.__subclasses__():
        with tempconfig({"pixel_width": 640, "pixel_height": 360, "frame_rate": 24, "media_dir": "/tmp/manim", "disable_caching": True, "verbosity": "ERROR"}):
            scene = cls(); scene.render()
            shutil.copy(scene.renderer.file_writer.movie_file_path, f"{out}/{cls.__name__}.mp4")
