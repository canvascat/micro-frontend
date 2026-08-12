import { Link } from "react-router-dom";

export function DetailPage() {
  return (
    <div className="panel">
      <h3>详情页</h3>
      <p>这是 React Router history 模式下的二级路由：`/detail`。</p>
      <Link className="secondary-button" to="/">
        返回概览
      </Link>
    </div>
  );
}
