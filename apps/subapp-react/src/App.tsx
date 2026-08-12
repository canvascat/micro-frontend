import { NavLink, Route, Routes } from "react-router-dom";
import { HomePage } from "./pages/HomePage";
import { DetailPage } from "./pages/DetailPage";

export function App() {
  return (
    <section className="subapp-shell" aria-labelledby="react-title">
      <header className="subapp-header">
        <div>
          <p className="eyebrow">SUBAPP REACT</p>
          <h2 id="react-title">React 工作台</h2>
        </div>
        <nav className="subnav" aria-label="React 子应用导航">
          <NavLink to="/" end>
            概览
          </NavLink>
          <NavLink to="/detail">详情</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/detail" element={<DetailPage />} />
      </Routes>
    </section>
  );
}
