import { getGlobalData, publishEvent } from "micro-frontend";
import { Link } from "react-router-dom";

type Profile = { name: string; role: string };

export function HomePage() {
  const profile = getGlobalData<Profile>("demo.profile");

  return (
    <div className="panel">
      <p>
        当前共享资料：{profile?.name ?? "未设置"} / {profile?.role ?? "未设置"}
      </p>
      <p>路由：浏览器 URL 同步（basename = {__APP_BASENAME__}）</p>
      <div className="actions">
        <Link className="primary-button" to="/detail">
          查看详情页
        </Link>
        <button
          className="secondary-button"
          type="button"
          onClick={() =>
            publishEvent("demo.child-message", {
              text: "来自 React 子应用的问候",
              sentAt: new Date().toISOString(),
            })
          }
        >
          通知主应用
        </button>
      </div>
    </div>
  );
}
